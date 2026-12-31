//! Offline CPU material study. The one-metre square work area uses millimetres.
mod finish;
mod light;
mod shape;
use glam::{vec3, Vec3};
use shape::*;
use std::{f32::consts::TAU, fs, path::Path, time::Instant};
const EPS: f32 = 0.003;
struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(747796405).wrapping_add(2891336453);
        let w = ((self.0 >> ((self.0 >> 28) + 4)) ^ self.0).wrapping_mul(277803737);
        ((w ^ (w >> 22)) >> 8) as f32 / 16777216.
    }
    fn disk(&mut self) -> (f32, f32) {
        let a = self.next() * TAU;
        let r = self.next().sqrt();
        (a.cos() * r, a.sin() * r)
    }
    fn scatter(&mut self, n: Vec3) -> Vec3 {
        let (u, v) = n.any_orthonormal_pair();
        let (x, y) = self.disk();
        x * u + y * v + (1. - x * x - y * y).max(0.).sqrt() * n
    }
}
struct World {
    bodies: Vec<Body>,
    wood: Vec<u8>,
}
impl World {
    fn new() -> Self {
        let bytes = include_bytes!("../../assets/surfaces/wood_table_001_diff_1k.jpg");
        let wood = jpeg_decoder::Decoder::new(&bytes[..])
            .decode()
            .expect("bundled timber");
        assert_eq!(wood.len(), 1024 * 1024 * 3);
        Self {
            bodies: arrangement(),
            wood,
        }
    }
    fn hit(&self, o: Vec3, d: Vec3, limit: f32) -> Hit {
        let mut h = Hit::new(limit);
        if d.y < 0. {
            let t = -o.y / d.y;
            let p = o + t * d;
            if t > EPS && t < limit && p.x.abs() <= 500. && p.z.abs() <= 500. {
                h.t = t;
                h.local = p;
            }
        }
        let inv = vec3(1. / d.x, 1. / d.y, 1. / d.z).clamp(Vec3::splat(-1e12), Vec3::splat(1e12));
        for body in &self.bodies {
            body.trace(o, d, inv, &mut h);
        }
        h
    }
}
#[derive(Copy, Clone)]
struct Lens {
    name: &'static str,
    eye: Vec3,
    aim: Vec3,
    focus: f32,
    fov: f32,
    radius: f32,
}
const VIEWS: [Lens; 3] = [
    Lens {
        name: "whiskey",
        eye: vec3(18., 107., 293.),
        aim: vec3(0., 51., 0.),
        focus: 282.,
        fov: 30.5,
        radius: 4.3,
    },
    Lens {
        name: "bar",
        eye: vec3(-90., 217., 591.),
        aim: vec3(4., 125., -68.),
        focus: 661.,
        fov: 33.,
        radius: 6.8,
    },
    Lens {
        name: "detail",
        eye: vec3(101., 154., 151.),
        aim: vec3(48., 6., 23.),
        focus: 195.,
        fov: 31.,
        radius: 2.4,
    },
];
fn render(scene: &World, lens: Lens, w: usize, h: usize, spp: usize) -> Vec<u8> {
    let mut frame = vec![Vec3::ZERO; w * h];
    let dir = (lens.aim - lens.eye).normalize();
    let right = dir.cross(Vec3::Y).normalize();
    let up = right.cross(dir);
    let scale = 2. * (lens.fov.to_radians() * 0.5).tan() / h as f32;
    let threads = std::thread::available_parallelism()
        .map_or(1, usize::from)
        .min(12);
    std::thread::scope(|scope| {
        for (stripe, part) in frame.chunks_mut(w * h.div_ceil(threads)).enumerate() {
            scope.spawn(move || {
                for (i, pixel) in part.iter_mut().enumerate() {
                    let x = i % w;
                    let y = i / w + stripe * h.div_ceil(threads);
                    let mut rng = Rng((y * w + x) as u32 ^ 0xa135c0);
                    let mut color = Vec3::ZERO;
                    let rotation = rng.next();
                    let radial = rng.next();
                    for k in 0..spp {
                        let dx = x as f32 + rng.next() - w as f32 * 0.5;
                        let dy = h as f32 * 0.5 - y as f32 - rng.next();
                        let aim = dir + (dx * right + dy * up) * scale;
                        let r = lens.radius * ((k as f32 + radial) / spp as f32).sqrt();
                        let a = TAU * (k as f32 * 0.618034 + rotation);
                        let off = r * (right * a.cos() + up * a.sin());
                        let ray = (aim * lens.focus - off).normalize();
                        let sample = scene.path(lens.eye + off, ray, &mut rng);
                        color += sample.min(Vec3::splat(13.));
                    }
                    let v = vec3(x as f32 / w as f32 - 0.5, y as f32 / h as f32 - 0.5, 0.);
                    *pixel = color * ((1. - 0.61 * v.length_squared()) / spp as f32);
                }
            });
        }
    });
    // Halation from highlights in linear space, before display mapping.
    let mut bloom: Vec<_> = frame
        .iter()
        .map(|c| (*c - Vec3::splat(1.55)).max(Vec3::ZERO))
        .collect();
    for radius in [w / 96, w / 57, w / 38] {
        for (len, stride) in [(w, 1), (h, w)] {
            let src = bloom.clone();
            for (i, c) in bloom.iter_mut().enumerate() {
                let k = i / stride % len;
                let lo = k.saturating_sub(radius);
                let hi = (k + radius).min(len - 1);
                let mut total = Vec3::ZERO;
                for j in lo..=hi {
                    total += src[i - k * stride + j * stride];
                }
                *c = total / ((hi - lo + 1) as f32);
            }
        }
    }
    let mut rgb = Vec::with_capacity(w * h * 3);
    for (c, glow) in frame.into_iter().zip(bloom) {
        let c = c + glow * vec3(0.23, 0.157, 0.107);
        rgb.extend(c.to_array().map(|p| {
            let p = p.max(0.);
            let tone = (p * (2.51 * p + 0.03)) / (p * (2.43 * p + 0.59) + 0.14);
            (255. * tone.powf(1. / 2.2) + 0.5) as u8
        }));
    }
    develop(&rgb, w, h, spp)
}

// Two small cross-bilateral passes in display space. Use the local mean as a
// guide so isolated high-energy paths do not keep their full contrast.
fn develop(raw: &[u8], w: usize, h: usize, spp: usize) -> Vec<u8> {
    let mut pixels: Vec<_> = raw
        .chunks_exact(3)
        .map(|c| vec3(c[0] as f32, c[1] as f32, c[2] as f32))
        .collect();
    let idx =
        |x: i32, y: i32| x.clamp(0, w as i32 - 1) as usize + y.clamp(0, h as i32 - 1) as usize * w;
    let sigma = (166. / (spp as f32).sqrt()).clamp(9., 29.);
    for radius in [1, 2] {
        let source = pixels.clone();
        let guide: Vec<_> = (0..pixels.len())
            .map(|i| {
                let x = (i % w) as i32;
                let y = (i / w) as i32;
                (source[i] * 2.
                    + source[idx(x - 1, y)]
                    + source[idx(x + 1, y)]
                    + source[idx(x, y - 1)]
                    + source[idx(x, y + 1)])
                    / 6.
            })
            .collect();
        for (i, result) in pixels.iter_mut().enumerate() {
            let x = (i % w) as i32;
            let y = (i / w) as i32;
            let mut sum = Vec3::ZERO;
            let mut mass = 0.;
            for v in -radius..=radius {
                for u in -radius..=radius {
                    let j = idx(x + u, y + v);
                    let delta = (guide[j] - guide[i]).length_squared() / (sigma * sigma);
                    let k = 1. / ((1. + delta * delta) * (1. + 0.31 * (u * u + v * v) as f32));
                    sum += k * source[j];
                    mass += k;
                }
            }
            *result = source[i].lerp(sum / mass, if radius == 1 { 0.85 } else { 0.69 });
        }
    }
    let mut out = Vec::with_capacity(raw.len());
    for c in pixels {
        out.extend(c.to_array().map(|v| (v + 0.5) as u8));
    }
    out
}

pub fn run(args: &[String]) -> Result<(), Box<dyn std::error::Error>> {
    if args.is_empty() || args.len() > 4 {
        return Err("study OUT [WIDTH] [SAMPLES] [whiskey|bar|detail]".into());
    }
    let width: usize = args.get(1).map_or("1080", String::as_str).parse()?;
    let samples: usize = args.get(2).map_or("48", String::as_str).parse()?;
    if !(128..=2400).contains(&width) || !(1..=1024).contains(&samples) {
        return Err("Width 128..2400 and samples 1..1024 required".into());
    }
    let height = (width * 2 + 1) / 3;
    let out = Path::new(&args[0]);
    let world = World::new();
    let mut shots = vec![];
    for lens in VIEWS {
        if args.get(3).is_some_and(|s| s != lens.name) {
            continue;
        }
        fs::create_dir_all(out)?;
        let start = Instant::now();
        let rgb = render(&world, lens, width, height, samples);
        let seconds = start.elapsed().as_secs_f32();
        let file = format!("{}.jpg", lens.name);
        jpeg_encoder::Encoder::new_file(out.join(&file), 94)?.encode(
            &rgb,
            width as u16,
            height as u16,
            jpeg_encoder::ColorType::Rgb,
        )?;
        eprintln!("{file} {seconds:0.2} seconds");
        shots.push(serde_json::json!({"image":file,"eye_mm":lens.eye.to_array(),"aim_mm":lens.aim.to_array(),"focus_mm":lens.focus,"lens_radius_mm":lens.radius,"vertical_fov":lens.fov,"seconds":seconds}));
    }
    if shots.is_empty() {
        return Err("Unknown study camera".into());
    }
    let report = serde_json::json!({"renderer":"SaltCreekEngine CPU reference","size":[width,height],"samples":samples,"counter_mm":[1000,1000],"shots":shots});
    fs::write(out.join("study.json"), serde_json::to_vec_pretty(&report)?)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use Medium::*;
    #[test]
    fn seeded_paths_repeat_and_views_are_distinct() {
        let w = World::new();
        let a = render(&w, VIEWS[0], 64, 43, 2);
        assert_eq!(a, render(&w, VIEWS[0], 64, 43, 2));
        assert_ne!(a, render(&w, VIEWS[1], 64, 43, 2));
        assert!(a.iter().max().unwrap() - a.iter().min().unwrap() > 128);
    }
    #[test]
    fn liquid_and_empty_wall_sequences() {
        let w = World::new();
        for (y, core) in [(35., Rye), (68., Air)] {
            let mut p = vec3(0., y, 110.);
            for (a, b) in [(Air, Flint), (Flint, core), (core, Flint), (Flint, Air)] {
                let d = -Vec3::Z;
                let hit = w.hit(p, d, 200.);
                let expected = if hit.n.dot(d) < 0. { (a, b) } else { (b, a) };
                assert_eq!(hit.mat, Material::Boundary(expected.0, expected.1));
                p += d * (hit.t + EPS);
            }
        }
    }
    #[test]
    fn meniscus_and_heavy_base() {
        let w = World::new();
        let d = -Vec3::Y;
        let h = w.hit(vec3(0., 110., 0.), d, 200.);
        assert_eq!(h.mat, Material::Boundary(Air, Rye));
        assert!((110. - h.t - 49.).abs() < 0.001);
        let base = w.hit(vec3(0., 48., 0.), d, 100.);
        assert_eq!(base.mat, Material::Boundary(Rye, Flint));
        assert!((48. - base.t - 10.).abs() < 0.001);
    }
}
