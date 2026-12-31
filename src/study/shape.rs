//! Surfaces of revolution, in millimetres. A profile travels outward across
//! the foot, up the exterior and back down the hollow interior. Each boundary
//! knows the media on its two sides, including the wetted inside of the cup.
use super::*;
use glam::{vec2, Vec2};
use Material::*;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Medium {
    Air,
    Flint,
    Olive,
    Rye,
}
impl Medium {
    pub fn ior(self) -> f32 {
        match self {
            Self::Air => 1.,
            Self::Flint => 1.516,
            Self::Olive => 1.526,
            Self::Rye => 1.36,
        }
    }
    pub fn beer(self, length: f32) -> Vec3 {
        let loss = match self {
            Self::Air => return Vec3::ONE,
            Self::Flint => vec3(0.003, 0.0012, 0.002),
            Self::Olive => vec3(0.153, 0.071, 0.238),
            Self::Rye => vec3(0.002, 0.017, 0.059),
        };
        (-length * loss).exp()
    }
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Material {
    Boundary(Medium, Medium),
    Brass,
    Bronze,
    Wick,
    Flame,
    Cork,
    Paper,
    Coin(usize),
    Walnut,
}
#[derive(Clone, Copy)]
pub struct Hit {
    pub t: f32,
    pub n: Vec3,
    pub local: Vec3,
    pub mat: Material,
}
impl Hit {
    pub fn new(t: f32) -> Self {
        Self {
            t,
            n: Vec3::Y,
            local: Vec3::ZERO,
            mat: Walnut,
        }
    }
}
struct Segment {
    y: f32,
    r: f32,
    dy: f32,
    dr: f32,
    n0: Vec2,
    n1: Vec2,
    mat: Material,
}
pub struct Body {
    at: Vec3,
    extent: Vec3,
    center: Vec3,
    parts: Vec<Segment>,
    horizontal: bool,
}
impl Body {
    pub fn new(at: Vec3, profile: &[(f32, f32)], mat: Material) -> Self {
        let top = profile.iter().map(|v| v.0).fold(f32::MIN, f32::max);
        let base = profile.iter().map(|v| v.0).fold(f32::MAX, f32::min);
        let radius = profile.iter().map(|v| v.1).fold(0., f32::max);
        let normals: Vec<_> = profile
            .windows(2)
            .map(|w| vec2(w[1].0 - w[0].0, w[0].1 - w[1].1).normalize())
            .collect();
        let mut parts = Vec::new();
        for (i, pair) in profile.windows(2).enumerate() {
            let (y, r) = pair[0];
            let (y2, r2) = pair[1];
            let n = normals[i];
            assert!(n.is_finite() && r >= 0. && r2 >= 0.);
            let smooth = |j: usize| match normals.get(j) {
                Some(other) if n.dot(*other) > 0.48 => (n + *other).normalize(),
                _ => n,
            };
            parts.push(Segment {
                y,
                r,
                dy: y2 - y,
                dr: r2 - r,
                n0: smooth(i.wrapping_sub(1)),
                n1: smooth(i + 1),
                mat,
            });
        }
        Self {
            at,
            extent: vec3(radius, (top - base) * 0.5, radius) + Vec3::splat(0.001),
            center: at + Vec3::Y * ((top + base) * 0.5),
            parts,
            horizontal: false,
        }
    }
    fn wet(mut self, level: f32, glass: Medium) -> Self {
        for s in &mut self.parts {
            if s.y <= level && s.y + s.dy <= level && (s.dy < 0. || (s.dy == 0. && s.dr < 0.)) {
                s.mat = Boundary(Medium::Rye, glass);
            }
        }
        self
    }
    pub fn trace(&self, o: Vec3, d: Vec3, inv: Vec3, h: &mut Hit) {
        // The wick adjuster uses the same profiles on the X axis.
        let swap = |v: Vec3| vec3(v.y, v.x, v.z);
        let (o, d, inv) = if self.horizontal {
            (swap(o), swap(d), swap(inv))
        } else {
            (o, d, inv)
        };
        let q = (self.center - o) * inv;
        let e = self.extent * inv.abs();
        let lo = (q - e).max_element().max(EPS);
        let hi = (q + e).min_element().min(h.t);
        if lo > hi {
            return;
        }
        let p = o - self.at;
        let dd = d.x * d.x + d.z * d.z;
        let y0 = p.y + d.y * lo;
        let y1 = p.y + d.y * hi;
        for s in &self.parts {
            if s.y.max(s.y + s.dy) < y0.min(y1) - 0.002 || s.y.min(s.y + s.dy) > y0.max(y1) + 0.002
            {
                continue;
            }
            let (t, u) = if s.dy == 0. {
                if d.y.abs() < 1e-8 {
                    continue;
                }
                let t = (s.y - p.y) / d.y;
                if t < EPS || t >= h.t {
                    continue;
                }
                let v = p + d * t;
                (t, ((v.x * v.x + v.z * v.z).sqrt() - s.r) / s.dr)
            } else {
                // Solve |p.xz + t*d.xz|^2 = (r + slope*(p.y+t*d.y-y))^2.
                // Shift the origin close to the segment to keep fine rims stable.
                let start = ((s.y - p.y) / d.y).clamp(lo, hi);
                let start = if d.y.abs() < 1e-7 { lo } else { start };
                let v = p + d * start;
                let k = s.dr / s.dy;
                let r = s.r + (v.y - s.y) * k;
                let rd = d.y * k;
                let a = dd - rd * rd;
                let b = v.x * d.x + v.z * d.z - r * rd;
                let c = v.x * v.x + v.z * v.z - r * r;
                let disc = b * b - a * c;
                if disc < 0. {
                    continue;
                }
                let root = disc.sqrt();
                let m = -b - root.copysign(b);
                let t0 = m / a + start;
                let t1 = c / m + start;
                let ok = |t: f32| {
                    t >= EPS && t < h.t && (0.0..=1.0).contains(&((p.y + t * d.y - s.y) / s.dy))
                };
                let t = if ok(t0.min(t1)) {
                    t0.min(t1)
                } else if ok(t0.max(t1)) {
                    t0.max(t1)
                } else {
                    continue;
                };
                (t, (p.y + t * d.y - s.y) / s.dy)
            };
            if !(0.0..=1.0).contains(&u) {
                continue;
            }
            let local = p + t * d;
            let n = s.n0.lerp(s.n1, u);
            let radial = vec3(local.x, 0., local.z).normalize_or_zero();
            *h = Hit {
                t,
                n: (radial * n.x + Vec3::Y * n.y).normalize_or_zero(),
                local,
                mat: s.mat,
            };
            if self.horizontal {
                h.n = swap(h.n);
            }
        }
    }
}

pub const LAMP: Vec3 = vec3(122., 0., -140.);
pub const BOTTLE: Vec3 = vec3(-104., 0., -104.);
pub const COINS: [Vec3; 4] = [
    vec3(65., 0., 23.),
    vec3(86., 0., 46.),
    vec3(75., 0., -6.),
    vec3(85., 1.92, 44.),
];
pub fn arrangement() -> Vec<Body> {
    use Medium::*;
    let glass = Boundary(Air, Flint);
    let oil = Boundary(Air, Rye);
    let mut objects = vec![
        Body::new(
            Vec3::ZERO,
            &[
                (0., 0.),
                (0., 30.),
                (0.32, 31.6),
                (1.2, 32.7),
                (2.4, 33.1),
                (4., 33.15),
                (5.4, 32.9),
                (7., 33.2),
                (13., 33.55),
                (19., 34.1),
                (86., 39.45),
                (90., 39.9),
                (91.2, 39.52),
                (91.65, 38.74),
                (91.25, 37.9),
                (90., 37.62),
                (51., 34.42),
                (15., 31.43),
                (12., 30.65),
                (10.7, 29.1),
                (10., 26.),
                (10., 0.),
            ],
            glass,
        )
        .wet(51., Flint),
        Body::new(
            BOTTLE,
            &[
                (0., 0.),
                (0., 39.),
                (1., 42.),
                (4., 44.),
                (8., 44.2),
                (11., 43.8),
                (14., 44.),
                (17., 44.),
                (18., 43.5),
                (23., 43.5),
                (24., 44.),
                (28., 44.),
                (31., 43.45),
                (120., 43.45),
                (128., 43.5),
                (136., 44.),
                (142., 44.),
                (145., 43.),
                (148., 44.),
                (155., 44.),
                (165., 42.),
                (171., 39.),
                (178., 32.),
                (186., 22.),
                (192., 18.),
                (199., 16.5),
                (251., 15.5),
                (253., 19.),
                (255., 19.),
                (258., 18.),
                (259., 20.),
                (270., 20.),
                (272., 19.),
                (273., 12.),
                (266., 11.),
                (195., 12.),
                (186., 16.),
                (176., 26.),
                (166., 36.),
                (155., 40.),
                (121., 40.),
                (15., 40.),
                (10., 37.),
                (9., 32.),
                (9., 0.),
            ],
            Boundary(Air, Olive),
        )
        .wet(121., Olive),
        Body::new(BOTTLE, &[(121., 40.), (121., 0.)], oil),
        Body::new(BOTTLE, &[(32., 43.83), (126., 43.83)], Paper),
        Body::new(
            BOTTLE,
            &[
                (258., 0.),
                (258., 11.1),
                (273., 11.6),
                (275., 13.),
                (286., 13.6),
                (287., 12.),
                (287., 0.),
            ],
            Cork,
        ),
    ];
    // The inner wall has a vertex at the top of the meniscus.
    objects.push(Body::new(
        Vec3::ZERO,
        &[
            (51., 34.42),
            (50.2, 34.28),
            (49.5, 34.02),
            (49.12, 33.54),
            (49., 32.4),
            (49., 0.),
        ],
        oil,
    ));
    let mut add = |profile: &[(f32, f32)], m| objects.push(Body::new(LAMP, profile, m));
    add(
        &[
            (0., 0.),
            (0., 63.),
            (1.7, 68.),
            (4., 69.),
            (6., 68.),
            (7., 66.),
            (8., 66.),
            (10., 62.),
            (11., 55.),
            (14., 51.),
            (19., 45.),
            (21., 38.),
            (22., 37.),
            (23., 39.),
            (25., 39.),
            (26., 37.),
            (29., 29.),
            (32., 25.),
            (35., 24.),
            (38., 27.),
            (40., 35.),
            (42., 36.),
            (45., 47.),
            (51., 54.),
            (61., 58.),
            (72., 59.),
            (76., 58.7),
            (77., 60.),
            (79., 60.),
            (80., 58.4),
            (81., 58.1),
            (83., 58.9),
            (85., 58.3),
            (88., 54.),
            (92., 46.),
            (98., 33.),
            (101., 31.),
            (104., 31.),
            (105., 34.),
            (108., 34.),
            (109., 0.),
        ],
        Brass,
    );
    add(
        &[
            (109., 0.),
            (109., 31.),
            (112., 31.),
            (114., 32.),
            (124., 34.),
            (127., 39.),
            (129., 39.),
            (130., 37.),
            (131., 23.),
            (133., 21.),
            (139., 16.),
            (143., 8.),
            (143., 0.),
        ],
        Bronze,
    );
    add(&[(143., 0.), (143., 6.), (148., 5.), (148., 0.)], Wick);
    add(
        &[
            (148., 0.1),
            (150., 5.),
            (154., 8.),
            (162., 9.),
            (172., 7.),
            (186., 3.),
            (198., 0.),
        ],
        Flame,
    );
    add(
        &[
            (129., 35.),
            (133., 37.),
            (141., 38.),
            (153., 45.),
            (165., 48.),
            (178., 48.),
            (188., 46.),
            (200., 41.),
            (217., 32.),
            (228., 28.),
            (241., 26.),
            (266., 26.),
            (285., 28.),
            (299., 31.),
            (301., 32.),
            (302., 31.),
            (301., 29.6),
            (286., 26.5),
            (266., 24.6),
            (241., 24.6),
            (228., 26.6),
            (217., 30.5),
            (200., 39.5),
            (188., 44.5),
            (178., 46.5),
            (165., 46.5),
            (153., 43.5),
            (141., 36.5),
            (133., 35.5),
            (129., 33.5),
        ],
        glass,
    );
    let mut key = Body::new(
        vec3(117., LAMP.x - 76., LAMP.z + 13.),
        &[
            (0., 0.),
            (0., 3.),
            (1., 4.),
            (1., 11.),
            (2., 12.),
            (5., 12.),
            (6., 10.),
            (6., 3.),
            (8., 2.),
            (36., 2.),
            (37., 4.),
            (46., 4.),
            (46., 0.),
        ],
        Brass,
    );
    key.horizontal = true;
    objects.push(key);
    for (x, z, r) in [
        (37., 44., 3.1),
        (39., 38., 1.4),
        (39., 50., 0.9),
        (47., 43., 1.3),
        (-34., 31., 2.2),
        (-39., 37., 1.1),
    ] {
        objects.push(Body::new(
            vec3(x, 0., z),
            &[
                (0., r),
                (r * 0.2, r * 0.81),
                (r * 0.37, r * 0.45),
                (r * 0.43, 0.),
            ],
            oil,
        ));
    }
    for (i, p) in COINS.into_iter().enumerate() {
        let r = [13.4, 15., 11.5, 12.3][i];
        objects.push(Body::new(
            p,
            &[
                (0., 0.),
                (0., r - 0.15),
                (0.23, r),
                (1.7, r),
                (1.92, r - 0.18),
                (1.92, r - 1.),
                (1.66, r - 1.2),
                (1.66, 0.),
            ],
            Coin(i),
        ));
    }
    objects
}
