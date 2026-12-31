use super::*;
use crate::STEP;

const MASS: f64 = 0.0146;
const RADIUS: f32 = 0.0057;
#[derive(Clone)]
pub(super) struct Bullet {
    p: Vec3,
    v: Vec3,
}
impl Bullet {
    pub(super) fn new(ray: Ray) -> Self {
        Self {
            p: ray.0,
            v: ray.1.normalize() * 260.,
        }
    }
}
#[derive(Clone, Debug)]
pub struct Impact {
    pub member: Id,
    pub tick: u32,
    pub entry: Vec3,
    pub exit: Vec3,
    pub before: f64,
    pub after: f64,
}

// Segment against local box. Ignore starts inside a collider, like the
// source ray query, and handle a parallel ray on a face without NaNs.
fn intersect(p: Vec3, d: Vec3, half: Vec3, limit: f32) -> Option<(f32, f32)> {
    let (mut a, mut b) = (f32::NEG_INFINITY, f32::INFINITY);
    for j in 0..3 {
        if d[j].abs() < 1e-8 {
            if p[j].abs() > half[j] {
                return None;
            }
            continue;
        }
        let s = (-half[j] - p[j]) / d[j];
        let t = (half[j] - p[j]) / d[j];
        a = a.max(s.min(t));
        b = b.min(s.max(t));
        if a > b || a > limit || b < 0. {
            return None;
        }
    }
    (a >= 0.).then_some((a, b))
}

fn drag(speed: f64) -> f64 {
    let mach = speed / (20.05 * 288.15_f64.sqrt());
    let table = [
        (0., 0.47),
        (0.4, 0.48),
        (0.5, 0.49),
        (0.6, 0.52),
        (0.7, 0.57),
        (0.8, 0.64),
        (0.9, 0.74),
        (1., 0.86),
        (1.1, 0.94),
        (1.2, 0.98),
        (1.5, 1.01),
        (2., 1.),
    ];
    let cd = table.windows(2).find(|w| mach <= w[1].0).map_or(1., |w| {
        let [(a, x), (b, y)] = [w[0], w[1]];
        x + (y - x) * (mach - a) / (b - a)
    });
    let area = std::f64::consts::PI * (RADIUS as f64).powi(2);
    (-0.5 * 101325. / (287.05 * 288.15) * cd * area / MASS * speed * STEP as f64).exp()
}
// Clip a unit ray to the finite cylinder cut by one previous impact.
// All points are in the member frame. A stopped projectile leaves a blind bore.
pub const BORE_RADIUS: f32 = RADIUS;
impl Impact {
    pub fn bore_interval(&self, origin: Vec3, direction: Vec3) -> Option<(f32, f32)> {
        let span = self.exit - self.entry;
        let axis = span.try_normalize()?;
        let offset = origin - self.entry;
        let u = offset.dot(axis);
        let v = direction.dot(axis);
        let (mut lo, mut hi) = (0.0_f32, f32::INFINITY);
        if v.abs() < 1e-7 {
            if u < 0. || u > span.length() {
                return None;
            }
        } else {
            let a = -u / v;
            let b = (span.length() - u) / v;
            lo = lo.max(a.min(b));
            hi = hi.min(a.max(b));
        }
        let x = offset - u * axis;
        let y = direction - v * axis;
        let a = y.length_squared();
        let b = x.dot(y);
        let c = x.length_squared() - RADIUS * RADIUS;
        if a < 1e-12 {
            if c > 0. {
                return None;
            }
        } else {
            let disc = b * b - a * c;
            if disc <= 0. {
                return None;
            }
            lo = lo.max((-b - disc.sqrt()) / a);
            hi = hi.min((-b + disc.sqrt()) / a);
        }
        (hi > lo).then_some((lo, hi))
    }
}

struct Path {
    member: Id,
    start: f32,
    entry: Vec3,
    direction: Vec3,
    length: f32,
    empty: Vec<(f32, f32)>,
}
impl Path {
    // Consume only solid material. Sorted intervals can overlap or touch.
    fn travel(&self, mut budget: f32) -> (f32, f32) {
        let mut at = 0_f32;
        let mut solid = 0.;
        for (a, b) in self
            .empty
            .iter()
            .copied()
            .chain([(self.length, self.length)])
        {
            let gap = (a.min(self.length) - at).max(0.);
            if gap > budget {
                return (at + budget, solid + budget);
            }
            solid += gap;
            budget -= gap;
            at = at.max(b.min(self.length));
        }
        (self.length, solid)
    }
}

impl Instance<'_> {
    fn nearest(&self, p: Vec3, dir: Vec3, mut limit: f32) -> Option<Path> {
        let mut best = None;
        for (i, m) in self.b.members.iter().enumerate() {
            if self.state[i].gone() {
                continue;
            }
            let inv = m.basis.transpose();
            let o = inv * (p - m.center);
            let d = inv * dir;
            let Some((t, end)) = intersect(o, d, m.collider, limit) else {
                continue;
            };
            let length = intersect(o, d, m.size * 0.5, f32::INFINITY).map_or(end, |v| v.1) - t;
            if length <= 0. {
                continue;
            }
            let entry = o + t * d;
            let mut empty: Vec<_> = self
                .hits
                .iter()
                .filter(|h| h.member == i)
                .filter_map(|h| h.bore_interval(entry, d))
                .collect();
            empty.sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
            let mut first = 0_f32;
            for &(a, b) in &empty {
                if a > first + 1e-6 {
                    break;
                }
                first = first.max(b);
            }
            // Once the outer face is reached, resolve the entire pass in
            // this tick, including an existing entrance channel. Otherwise
            // the next query could start inside and skip the remaining wood.
            if first >= length - 1e-6 {
                continue;
            }
            limit = t;
            best = Some(Path {
                member: i,
                start: t,
                entry,
                direction: d,
                length,
                empty,
            });
        }
        best
    }

    pub(super) fn advance(&mut self, mut b: Bullet) {
        let mut left = b.v.length() * STEP;
        for _ in 0..12 {
            if left <= 0.0001 {
                break;
            }
            let dir = b.v.normalize();
            let Some(path) = self.nearest(b.p, dir, left) else {
                b.p += dir * left;
                break;
            };
            let Path {
                member: i,
                start: t,
                entry,
                direction: d,
                length: len,
                ..
            } = path;
            let m = &self.b.members[i];
            let before = 0.5 * MASS * b.v.length_squared() as f64;
            let rate = m.resistance * 100.;
            let (depth, solid) = path.travel((before / rate) as f32);
            let cost = solid as f64 * rate;
            let after = if before > cost + 1. {
                before - cost
            } else {
                0.
            };
            self.hits.push(Impact {
                member: i,
                tick: self.tick + 1,
                entry,
                exit: entry + d * depth,
                before,
                after,
            });
            // Circular bore approximation, not Western's voxel spall model.
            let area = m.size.element_product() / m.size[m.axis];
            let loss = std::f32::consts::PI * RADIUS * RADIUS / area;
            self.state[i].loss = self.state[i].loss.max(loss as f64);
            self.changes.push(i);
            if after == 0. {
                break;
            }
            b.p += dir * (t + len + 0.002);
            b.v = dir * (2. * after / MASS).sqrt() as f32;
            left -= t + len;
        }
        if self
            .hits
            .last()
            .is_none_or(|h| h.tick != self.tick + 1 || h.after > 0.)
        {
            b.v.y -= 9.8 * STEP;
            b.v *= drag(b.v.length() as f64) as f32;
            // The isolated replay stops tracking outgoing rounds outside the building.
            if b.p.length() <= self.b.radius || b.v.dot(b.p) < 0. {
                self.flight = Some(b);
            }
        }
        if !self.changes.is_empty() {
            self.round(true);
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parallel_boundary_and_inside() {
        assert_eq!(
            intersect(Vec3::new(-2., 1., 0.), Vec3::X, Vec3::ONE, 2.),
            Some((1., 3.))
        );
        assert!(intersect(Vec3::ZERO, Vec3::X, Vec3::ONE, 2.).is_none());
        assert!(intersect(Vec3::new(-2., 2., 0.), Vec3::X, Vec3::ONE, 2.).is_none());
    }
}
