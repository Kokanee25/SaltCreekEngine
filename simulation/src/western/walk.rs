//! Fixed-height walking against the same attached, oriented boxes as shots.
//! Detached pieces need their own moving-body contacts once debris is integrated.
use super::{Id, Instance};
use glam::{Mat3, Vec3};

const EPS: f32 = 0.00001;

// Vector from a box to the closest point on the capsule axis, in box space.
// Squared point-to-box distance is convex along the segment. Its derivative
// has the sign of the separation dotted with the segment direction.
fn separation(start: Vec3, axis: Vec3, half: Vec3) -> Vec3 {
    let gap = |t| {
        let p: Vec3 = start + axis * t;
        p - p.clamp(-half, half)
    };
    let lo = gap(0.);
    if lo.dot(axis) >= 0. {
        return lo;
    }
    let hi = gap(1.);
    if hi.dot(axis) <= 0. {
        return hi;
    }
    let (mut a, mut b) = (0., 1.);
    for _ in 0..22 {
        let t = 0.5 * (a + b);
        let v = gap(t);
        let d = v.dot(axis);
        if d == 0. {
            return v;
        }
        if d < 0. {
            a = t;
        } else {
            b = t;
        }
    }
    gap(0.5 * (a + b))
}

// Advance to the separating plane, then refine it on rounded edges. A long
// move cannot step across a thin plank between endpoint overlap checks.
fn sweep(start: Vec3, axis: Vec3, delta: Vec3, half: Vec3, radius: f32) -> Option<(f32, Vec3)> {
    let mut t = 0.;
    let mut normal = Vec3::ZERO;
    for _ in 0..20 {
        let gap = separation(start + delta * t, axis, half);
        let distance = gap.length();
        if distance < EPS {
            // A valid spawn starts outside solid geometry. Fail closed on a
            // degenerate overlap where no separation direction exists.
            return Some((t, -delta.normalize_or_zero()));
        }
        normal = gap / distance;
        let closing = -delta.dot(normal);
        if closing <= 1e-6 * delta.length() {
            return None;
        }
        if distance <= radius + EPS {
            return Some((t, normal));
        }
        t += (distance - radius) / closing;
        if t > 1. {
            // A contact exactly at the end can round a few micrometres
            // beyond this move. Use the same tolerance at either endpoint.
            let end = separation(start + delta, axis, half);
            return (end.length() <= radius + EPS).then(|| (1., end.normalize_or_zero()));
        }
    }
    Some((t, normal))
}

impl Instance<'_> {
    /// Move an upright capsule from a clear foot position on a level plane.
    /// Returns the new foot position and the first member contacted on approach.
    pub fn walk_capsule(
        &self,
        feet: Vec3,
        delta: Vec3,
        height: f32,
        radius: f32,
    ) -> (Vec3, Option<Id>) {
        assert!(height >= 2. * radius && radius > 0. && delta.y == 0.);
        let mut pos = feet;
        let mut remaining = delta;
        let mut first = None;
        let axis = Vec3::Y * (height - 2. * radius);
        // Slide along the first obstruction, resweeping the remainder at
        // corners. If several faces trap us, discard the unverified remainder.
        for _ in 0..4 {
            if remaining.length_squared() < 1e-14 {
                break;
            }
            let bottom = pos + Vec3::Y * radius;
            let middle = bottom + 0.5 * (remaining + axis);
            let extent = 0.5 * (remaining.abs() + axis) + Vec3::splat(radius + EPS);
            let mut nearest = None;
            let mut time = 1.;
            for (id, state) in self.state.iter().enumerate() {
                if state.gone() {
                    continue;
                }
                let (center, basis, size) = self.b.world_box(id);
                let half = size * 0.5;
                let bounds =
                    Mat3::from_cols(basis.x_axis.abs(), basis.y_axis.abs(), basis.z_axis.abs())
                        * half;
                if (middle - center).abs().cmpgt(extent + bounds).any() {
                    continue;
                }
                let inv = basis.transpose();
                if let Some((t, n)) = sweep(
                    inv * (bottom - center),
                    inv * axis,
                    inv * remaining,
                    half,
                    radius,
                ) {
                    if nearest.is_none() || t < time {
                        let world = basis * n;
                        let normal = Vec3::new(world.x, 0., world.z).normalize_or_zero();
                        if normal.dot(remaining) < 0. {
                            nearest = Some((id, normal));
                            time = t;
                        }
                    }
                }
            }
            pos += remaining * time;
            let Some((id, normal)) = nearest else {
                break;
            };
            first.get_or_insert(id);
            remaining *= 1. - time;
            remaining -= normal * remaining.dot(normal);
        }
        (pos, first)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rounded_ends_allow_headroom_but_catch_a_low_lintel() {
        for (y, blocks) in [(1.90, false), (1.77, true), (0.06, true), (-0.10, false)] {
            let hit = sweep(
                Vec3::new(0., 0.3 - y, 2.),
                Vec3::Y * 1.2,
                -Vec3::Z * 4.,
                Vec3::new(1., 0.025, 0.01),
                0.3,
            );
            assert_eq!(hit.is_some(), blocks, "beam at {y}");
        }
    }

    #[test]
    fn rounded_corner_allows_a_near_miss() {
        let cross = |x| {
            sweep(
                Vec3::new(x, 0., 3.),
                Vec3::Y,
                -Vec3::Z * 6.,
                Vec3::new(1., 1., 0.01),
                0.3,
            )
        };
        assert!(cross(1.301).is_none());
        let (t, n) = cross(1.24).unwrap();
        assert!((3. - 6. * t - 0.19).abs() < 0.0001);
        assert!(n.abs_diff_eq(Vec3::new(0.8, 0., 0.6), 0.0001));
    }
}
