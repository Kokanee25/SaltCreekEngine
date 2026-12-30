use super::*;
use glam::vec2;
use Material::*;

pub fn hash(x: i32, y: i32) -> f32 {
    let mut q = (x as u32).wrapping_mul(73856093) ^ (y as u32).wrapping_mul(19349663);
    q = (q ^ (q >> 16)).wrapping_mul(0x7feb352d);
    q = (q ^ (q >> 15)).wrapping_mul(0x846ca68b);
    ((q ^ (q >> 16)) >> 8) as f32 / 16777216.
}
pub fn noise(x: f32, y: f32) -> f32 {
    let (i, j) = (x.floor() as i32, y.floor() as i32);
    let a = x - i as f32;
    let b = y - j as f32;
    let a = a * a * (3. - 2. * a);
    let b = b * b * (3. - 2. * b);
    (1. - b) * ((1. - a) * hash(i, j) + a * hash(i + 1, j))
        + b * ((1. - a) * hash(i, j + 1) + a * hash(i + 1, j + 1))
}
pub fn ramp(lo: f32, hi: f32, x: f32) -> f32 {
    let f = ((x - lo) / (hi - lo)).clamp(0., 1.);
    f * f * (3. - 2. * f)
}
// Stroke coordinates occupy a 6 by 8 em square. Each pair of digits is a point.
fn lettering(word: &str, x: f32, y: f32, size: f32) -> bool {
    let u = x / size * 8. + word.len() as f32 * 4.;
    let v = 4. - y / size * 8.;
    if u < 0. || v < -0.6 || v > 8.6 {
        return false;
    }
    let glyph = match word.as_bytes().get((u / 8.) as usize) {
        Some(b'R') => "08005061635404 3468 0828",
        Some(b'Y') => "003460 3438 1858",
        Some(b'E') => "6100000868 0444 6768",
        Some(b'S') => "6110000103145465685807",
        Some(b'A') => "083068 1555 0818 5868",
        Some(b'L') => "00086867 0020",
        Some(b'T') => "01006061 3038 1858",
        Some(b'C') => "6150100107185867",
        Some(b'K') => "0008 600468 0020 0828",
        Some(b'1') => "123038 1858",
        Some(b'8') => "1050616354130110 145465675818070514",
        Some(b'2') => "02105061625307686867",
        _ => return false,
    };
    let p = vec2(u % 8. - 1., v);
    for path in glyph.split_whitespace() {
        let mut prev: Option<glam::Vec2> = None;
        for pt in path.as_bytes().chunks_exact(2) {
            let q = vec2((pt[0] - 48) as f32, (pt[1] - 48) as f32);
            if let Some(a) = prev {
                let d: glam::Vec2 = q - a;
                let closest = a + d * ((p - a).dot(d) / d.length_squared().max(0.01)).clamp(0., 1.);
                if (p - closest).length() < if d.x.abs() < 0.5 { 0.82 } else { 0.48 } {
                    return true;
                }
            }
            prev = Some(q);
        }
    }
    false
}
fn label(x: f32, y: f32) -> Vec3 {
    let fiber = noise(x * 2.7, y * 2.3);
    let shade = 0.47 + 0.42 * noise(x * 0.12, y * 0.12) + fiber * 0.32;
    let edge = x.abs().max(y.abs() * 1.04);
    let ink = vec3(0.037, 0.016, 0.008);
    let claret = vec3(0.28, 0.027, 0.009);
    let stock = vec3(0.76, 0.56, 0.31);
    let mut c = stock;
    let medallion = (vec2(x * 0.69, y + 2.)).length();
    if (edge - 44.).abs() < 0.38 || (edge - 41.).abs() < 1.2 || (edge - 38.5).abs() < 0.22 {
        c = ink;
    }
    if (edge - 43.).abs() < 0.4 && (x + y).sin() > 0.1 {
        c = claret;
    }
    if medallion < 20.8 {
        c = claret;
    }
    if (medallion - 19.).abs() < 0.48 || (medallion - 17.7).abs() < 0.18 {
        c = stock;
    }
    if (medallion - 22.).abs() < 0.4 {
        c = ink;
    }
    if lettering("RYE", x, y + 2., 13.5) {
        c = stock;
    }
    if lettering("SALT CREEK", x, y - 27. + x * x * 0.0029, 6.7)
        || lettering("1882", x, y + 29., 6.)
    {
        c = ink;
    }
    if (y + 29.).abs() < 0.41 && x.abs() > 16. && x.abs() < 32. {
        c = claret;
    }
    if x.abs() > 35. && y.abs() > 33. && (x * 0.94 + y * 1.25).cos() > 0.32 {
        c = ink;
    }
    c * shade * (0.72 + 0.28 * ramp(47., 35., edge + fiber * 2.))
}
pub struct Finish {
    pub c: Vec3,
    pub n: Vec3,
    pub rough: f32,
    pub metal: f32,
}
impl World {
    pub fn material(&self, h: Hit) -> Finish {
        let p = h.local;
        let (x, y, z) = (p.x, p.y, p.z);
        let a = x.atan2(z);
        let r = x.hypot(z);
        let mut n = h.n;
        let mut rough = 0.55;
        let mut metal = 0.;
        let c = match h.mat {
            Walnut => {
                let q = z + 0.034 * x;
                let seam = ((q + 68.).rem_euclid(153.) - 76.5).abs();
                let warp = noise(x * 0.014, q * 0.037);
                let u = ((q + warp * 0.85) * 2.3 + 340.).rem_euclid(1024.) as usize;
                let v = (x * 1.65 + 520.).rem_euclid(1024.) as usize;
                let sample = |i: usize, j: usize| {
                    self.wood[((i % 1024) + (j % 1024) * 1024) * 3] as f32 / 255.
                };
                let grain = sample(u, v);
                let fibers = noise(x * 0.11, q * 5. + warp * 2.);
                let dirt = noise(x * 2., z * 2.);
                let ring = ((x - 46.).hypot(z - 38.) - 33.1)
                    .abs()
                    .min(((x + 59.).hypot(z - 14.) - 30.).abs());
                let stain = ramp(2.15, 0.38, ring + fibers * 0.46) * ramp(0.18, 0.71, warp);
                let dust = ramp(0.84, 0.97, dirt);
                let gouge = ramp(0.79, 0.94, noise(x * 0.033, (z - x * 0.38) * 2.7))
                    * ramp(0.37, 0.86, warp);
                let score = ramp(0.78, 0.97, noise(x * 0.076, (z + x * 0.71) * 4.2));
                let scar = gouge + 0.68 * score;
                rough = 0.10 + 0.16 * warp + 0.15 * stain + 0.12 * dirt + 0.15 * scar;
                let line = (sample(u + 1, v) - sample(u + 1023, v)) * 0.27 + 0.045 * (fibers - 0.5);
                n = vec3(
                    (sample(u, v + 1) - grain) * 0.087 + 0.018 * (dirt - 0.5),
                    1.,
                    line + 0.13 * scar,
                )
                .normalize();
                let c = vec3(0.31, 0.128, 0.046)
                    * (0.105 + grain * grain * 7.81)
                    * (0.65 + 0.48 * fibers + 0.28 * warp);
                c.lerp(
                    vec3(0.56, 0.315, 0.139),
                    0.59 * stain + 0.68 * scar + 0.53 * dust,
                ) * (0.14 + 0.86 * ramp(0.18, 0.87, seam))
            }
            Paper => label(a * 43.83 - 5., y - 79.),
            Cork => vec3(0.29, 0.128, 0.046) * (0.5 + noise(a * 26., y * 1.9)),
            Wick => Vec3::splat(0.01),
            Brass | Bronze => {
                let patina = noise(a * 9., y * 0.14) * 0.59
                    + noise(a * 54., y * 0.83) * 0.26
                    + noise(a * 215., y * 4.) * 0.15;
                let engraved = ((a * 44.).sin() * 0.5 + 0.5).powi(4);
                let cut = if (114.5..125.).contains(&y) {
                    ramp(0.16, 0.54, (a * 32.).cos())
                } else {
                    0.
                };
                let band = if (47.0..75.).contains(&y) {
                    engraved
                } else {
                    0.
                };
                let fleck = noise(a * 147., y * 5.);
                let tarnish = ramp(0.51, 0.83, patina + band * 0.124);
                metal = 0.92 - tarnish * 0.45;
                rough = 0.158 + 0.21 * tarnish + 0.105 * fleck;
                n = (n
                    + vec3(a.cos(), 0., -a.sin()) * (0.029 * (fleck - 0.5) + 0.074 * band)
                    + Vec3::Y * 0.015 * (y * 14.).sin())
                .normalize();
                let brass = if h.mat == Brass {
                    vec3(0.83, 0.494, 0.187)
                } else {
                    vec3(0.54, 0.254, 0.063)
                };
                brass.lerp(vec3(0.107, 0.062, 0.026), tarnish)
                    * (1. - cut * 0.97)
                    * (0.82 + 0.23 * fleck - 0.18 * band)
            }
            Coin(i) => {
                let theta = a + i as f32 * 2.14;
                let u = theta.cos() * r;
                let v = theta.sin() * r;
                let ridge = if n.y < 0.3 { (a * 119.).sin() } else { 0. };
                let date = lettering("1882", u, v + 6.7, 2.3);
                let star = r < 4.7 + 2.2 * (theta * 5.).cos();
                let relief =
                    if date || star || ((r - 9.).abs() < 0.66 && (theta * 31.).cos() > 0.18) {
                        1.
                    } else {
                        0.
                    };
                let specks = noise(u * 3., v * 3.);
                n = (n + vec3(
                    0.08 * ridge + 0.05 * (specks - 0.5),
                    0.,
                    0.22 * relief + 0.12 * ridge,
                ))
                .normalize();
                metal = 0.93;
                rough = 0.28 + 0.16 * specks;
                let alloy = if i == 1 || i == 2 {
                    vec3(0.69, 0.24, 0.103)
                } else {
                    vec3(0.79, 0.735, 0.615)
                };
                alloy * (0.37 + relief * 0.56 + specks * 0.23)
            }
            _ => unreachable!(),
        };
        Finish { c, n, rough, metal }
    }
}
