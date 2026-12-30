use super::*;
use finish::{hash, noise, ramp};
use Material::*;

const FIRE: Vec3 = vec3(122., 166., -140.);
const AMBER: Vec3 = vec3(1., 0.465, 0.148);
const WINDOW: Vec3 = vec3(-646., 391., 286.);
const SKY: Vec3 = vec3(0.55, 0.77, 1.);

// Unpolarized dielectric Fresnel with total internal reflection.
fn interface(d: Vec3, n: Vec3, ratio: f32) -> (f32, Vec3) {
    let i = (-d.dot(n)).clamp(0., 1.);
    let k = 1. - ratio * ratio * (1. - i * i);
    if k <= 0. {
        return (1., Vec3::ZERO);
    }
    let t = k.sqrt();
    let s = (ratio * i - t) / (ratio * i + t);
    let p = (i - ratio * t) / (i + ratio * t);
    (
        (s * s + p * p) * 0.5,
        (ratio * d + (ratio * i - t) * n).normalize(),
    )
}
fn glazing(p: Vec3, n: Vec3) -> Vec3 {
    // Fine waviness of hand-blown glass and the shallow cuts above the foot.
    let a = p.x.atan2(p.z);
    let height = p.y;
    let mut ripple = 0.014 * (noise(a * 6., height * 0.071) - 0.5);
    if height < 33. && p.x.hypot(p.z) < 36. && n.y.abs() < 0.35 {
        ripple += 0.104 * (a * 16.).sin() * ramp(34., 12., height);
    }
    // Incomplete ridges of a thumbprint. Reduce the specular coherence
    // only inside the contact patch on the outer glass.
    let x = (a - 0.82) * 37.;
    let y0 = (height - 63.) * 0.69 + x * 0.21;
    let radius = x.hypot(y0);
    if radius < 10. && p.x.hypot(p.z) > 37. {
        let ridges = (radius * 13. + noise(x * 0.22, y0 * 0.19) * 5.).sin();
        ripple += 0.048 * ramp(10., 6., radius) * ridges * noise(x, y0);
    }
    let y = 0.003 * (noise(a * 14., height * 0.31) - 0.5);
    (n + vec3(a.cos() * ripple, y, -a.sin() * ripple)).normalize()
}
fn room(p: Vec3, d: Vec3) -> Vec3 {
    // Distant backbar, window mullions and out-of-focus practical lights.
    if d.x < -0.001 {
        let w = p + d * ((WINDOW.x - p.x) / d.x) - WINDOW;
        if w.y.abs() < 552. && w.z.abs() < 223. {
            let grid = w.z.abs() < 9. || w.y.abs() < 10. || (w.z.abs() - 173.).abs() < 5.;
            return if grid {
                vec3(0.052, 0.031, 0.016)
            } else {
                SKY * (5.6 + w.y * 0.004)
            };
        }
    }
    if d.x > 0.01 {
        let q = p + d * ((793. - p.x) / d.x);
        if q.y > -235. && q.y < 753. && ((q.z - 33.).abs() < 29. || (q.z + 83.).abs() < 41.) {
            return vec3(1., 0.74, 0.44) * 8.;
        }
    }
    if d.z > 0.04 {
        let t = p + d * ((930. - p.z) / d.z);
        if t.y > -174. && t.y < 800. && ((t.x - 454.).abs() < 42. || (t.x + 327.).abs() < 80.) {
            return AMBER * 3.5;
        }
    }
    let wall = p + d * ((-1160. - p.z) / d.z.min(-0.001));
    let mut c = vec3(0.034, 0.021, 0.013) * (0.59 + 0.54 * d.y);
    if d.z < -0.04 {
        let x = wall.x;
        let y = wall.y;
        let shelf = (y + 172.).rem_euclid(293.);
        let index = (x / 108.).floor() as i32;
        let k = hash(index, ((y + 172.) / 293.).floor() as i32);
        let u = (x / 108.).rem_euclid(1.) - 0.5;
        c *= 0.33 + noise(x * 0.035, y * 0.003) * 0.71;
        if shelf < 24. {
            c *= 1.75;
        }
        let w = if shelf < 132. + 54. * k { 0.36 } else { 0.129 };
        if u.abs() < w && shelf > 24. && shelf < 206. + 60. * k {
            c *= 0.27 + k * 0.31;
            if u < -0.22 && u > -0.268 {
                c += AMBER * 0.066;
            }
            if (shelf - 84.).abs() < 26. {
                c += vec3(0.046, 0.024, 0.012) * k;
            }
        }
        // Mouldings around the backbar shelves.
        let rail = (x + 35.).rem_euclid(610.);
        if rail < 69. {
            c = vec3(0.102, 0.043, 0.019) * (0.72 + 0.25 * (rail * 0.23).sin());
        }
        if shelf < 7. {
            c += AMBER * 0.061;
        }
        for (xx, yy, r) in [
            (-551., 161., 7.),
            (-503., 150., 4.),
            (-302., 62., 13.),
            (271., 39., 4.),
            (689., 402., 13.),
            (329., 89., 4.),
            (-397., 283., 3.),
            (93., 321., 5.),
        ] {
            let q = ((x - xx) * (x - xx) + (y - yy) * (y - yy)) / (r * r);
            c += AMBER * (3.4 * ramp(1.35, 0.9, q) + 0.32 / (0.32 + q * 0.113));
        }
    }
    c
}

impl World {
    // Transparent direct shadows use straight chords and absorption. The path
    // itself refracts at every interface. This shortcut does not solve caustics.
    fn visibility(&self, p: Vec3, l: Vec3, range: f32) -> Vec3 {
        let mut o = p;
        let mut remain = range;
        let mut v = Vec3::ONE;
        let mut medium = Medium::Air;
        for _ in 0..14 {
            let h = self.hit(o, l, remain);
            if h.t >= remain || h.mat == Flame {
                return v;
            }
            if let Boundary(outside, inside) = h.mat {
                v *= medium.beer(h.t) * 0.94;
                medium = if h.n.dot(l) < 0. { inside } else { outside };
            } else {
                return Vec3::ZERO;
            }
            remain -= h.t + EPS;
            o += l * (h.t + EPS);
        }
        Vec3::ZERO
    }
    pub fn path(&self, mut o: Vec3, mut d: Vec3, rng: &mut Rng) -> Vec3 {
        let mut light = Vec3::ZERO;
        let mut weight = Vec3::ONE;
        let mut medium = Medium::Air;
        let mut bounces = 0;
        let mut diffuse = false;
        for step in 0..22 {
            let hit = self.hit(o, d, 5000.);
            if hit.t >= 5000. {
                // Direct area lighting is sampled below. A diffuse miss only
                // receives the residual room fill.
                light += weight
                    * if diffuse {
                        room(o, d).min(Vec3::splat(0.16))
                    } else {
                        room(o, d)
                    };
                break;
            }
            let p = o + d * hit.t;
            weight *= medium.beer(hit.t);
            if weight.max_element() < 0.001 {
                break;
            }
            match hit.mat {
                Flame => {
                    let edge = hit.n.dot(d).abs();
                    light += weight
                        * vec3(1., 0.52 + 0.26 * edge, 0.094 + 0.18 * edge)
                        * (7. + 10. * edge);
                    break;
                }
                Boundary(outside, inside) => {
                    let entering = hit.n.dot(d) < 0.;
                    let next = if entering { inside } else { outside };
                    let n = if entering { hit.n } else { -hit.n };
                    let mut normal = glazing(hit.local, n);
                    if normal.dot(d) >= 0. {
                        normal = n;
                    }
                    let (f, t) = interface(d, normal, medium.ior() / next.ior());
                    // Split low-probability reflections along the primary glass path.
                    // Stochastic selection alone makes small window lights very noisy.
                    if bounces == 0 && step < 6 && f < 0.42 {
                        let r = d.reflect(normal);
                        light += weight * f * self.specular(p + r * EPS, r, medium);
                        weight *= 1. - f;
                        d = t;
                        medium = next;
                    } else if rng.next() < f {
                        d = d.reflect(normal);
                    } else {
                        d = t;
                        medium = next;
                    }
                    o = p + d * EPS;
                }
                _ => {
                    let surface = self.material(hit);
                    let n = surface.n;
                    let v = -d;
                    let albedo = surface.c * (1. - surface.metal);
                    let f0 = Vec3::splat(0.041).lerp(surface.c, surface.metal);
                    let base = p + hit.n * EPS;
                    let (a, b) = rng.disk();
                    let (u, w) = rng.disk();
                    for (target, color, power) in [
                        (FIRE + vec3(a * 6., b * 14., 0.), AMBER, 58300.),
                        (WINDOW + vec3(0., u * 322., w * 235.), SKY, 413000.),
                    ] {
                        let delta = target - base;
                        let dist = delta.length();
                        let l = delta / dist;
                        let nl = n.dot(l);
                        if nl <= 0. {
                            continue;
                        }
                        let vis = self.visibility(base, l, dist);
                        let half = (l + v).normalize_or_zero();
                        let nh = n.dot(half).max(0.);
                        let nv = n.dot(v).max(0.05);
                        let alpha = (surface.rough * surface.rough).max(0.054);
                        let k = alpha * alpha;
                        let den = nh * nh * (k - 1.) + 1.;
                        let spec = (k / (4. * den * den * nv * nl.max(0.12))).min(18.);
                        let fres = f0 + (Vec3::ONE - f0) * (1. - v.dot(half).max(0.)).powi(5);
                        light += weight
                            * color
                            * vis
                            * (power * nl / (dist * dist))
                            * (albedo + fres * spec);
                    }
                    if bounces >= 2 {
                        break;
                    }
                    let fres = f0 + (Vec3::ONE - f0) * (1. - v.dot(n).max(0.)).powi(5);
                    let pr = (0.17 + 0.79 * surface.metal).max(fres.max_element().min(0.94));
                    if rng.next() < pr {
                        d = (d.reflect(n) + rng.scatter(n) * surface.rough.powi(2)).normalize();
                        weight *= fres / pr;
                    } else {
                        diffuse = true;
                        d = rng.scatter(n);
                        weight *= albedo / (1. - pr);
                    }
                    if d.dot(hit.n) <= 0. {
                        break;
                    }
                    o = base;
                    bounces += 1;
                }
            }
        }
        light
    }
    // Follow a split reflection through the wall of the glass, with a
    // bounded, single-light estimate at the next opaque surface.
    fn specular(&self, mut o: Vec3, mut d: Vec3, mut medium: Medium) -> Vec3 {
        let mut weight = Vec3::ONE;
        for _ in 0..5 {
            let h = self.hit(o, d, 5000.);
            if h.t >= 5000. {
                return weight * room(o, d);
            }
            o += d * h.t;
            weight *= medium.beer(h.t);
            if h.mat == Flame {
                return weight * AMBER * 10.;
            }
            if let Boundary(a, b) = h.mat {
                let (n, next) = if h.n.dot(d) < 0. { (h.n, b) } else { (-h.n, a) };
                let (f, t) = interface(d, n, medium.ior() / next.ior());
                if f < 1. {
                    d = t;
                    medium = next;
                    weight *= 1. - f;
                } else {
                    d = d.reflect(n);
                }
                o += d * EPS;
            } else {
                let s = self.material(h);
                let v = FIRE - o;
                return weight
                    * s.c
                    * (AMBER
                        * (0.16 + v.normalize().dot(s.n).max(0.) * 65000. / v.length_squared())
                        + SKY * 0.19);
            }
        }
        Vec3::ZERO
    }
}
#[test]
fn normal_incidence_and_total_reflection() {
    let (f, t) = interface(-Vec3::Y, Vec3::Y, 1. / 1.5);
    assert!((f - 0.04).abs() < 0.00001 && t == -Vec3::Y);
    assert_eq!(interface(vec3(0.866, -0.5, 0.), Vec3::Y, 1.5).0, 1.);
}
