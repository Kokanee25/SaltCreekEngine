//! Independent CPU diffuse paths over the offline renderer's oriented-solid BVH.
//! The measurement is irradiance/pi in linear RGB before receiver materials.
//! Neither the voxel occupancy nor the probe atlas is an input.
pub(crate) mod sun;
use super::scene::{Node, Scene};
use glam::{vec3, Quat, Vec3};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{error::Error, f32::consts::TAU, fs};

#[derive(Deserialize)]
struct Pose {
    p: [f32; 3],
    q: [f32; 4],
}
#[derive(Deserialize)]
struct Member {
    kind: String,
    broken: bool,
    wood: String,
    transform: Pose,
    size: [f32; 3],
}

fn paint(wood: &str) -> [f32; 4] {
    match wood {
        "floor" => [0.37, 0.22, 0.12, 0.],
        "dark_trim" | "iron" => [0.20, 0.11, 0.065, 0.],
        "stone" => [0.32, 0.29, 0.26, 0.],
        "saloon_red" | "painted_rust" => [0.39, 0.085, 0.05, 0.],
        _ => [0.46, 0.265, 0.14, 0.],
    }
}
fn exterior(y: f32) -> Vec3 {
    let t = ((y + 0.25) / 0.47).clamp(0., 1.);
    vec3(0.32, 0.24, 0.17).lerp(vec3(0.77, 0.88, 1.), t * t * (3. - 2. * t))
        * (0.85 + 0.45 * y.max(0.))
}

fn reciprocal(d: Vec3) -> Vec3 {
    Vec3::from_array(d.to_array().map(|x| 1. / x.abs().max(1e-15).copysign(x)))
}
struct World {
    scene: Scene,
    nodes: Vec<Node>,
}
struct Hit {
    t: f32,
    n: Vec3,
    rho: Vec3,
}
impl World {
    fn new(mut scene: Scene) -> Self {
        let nodes = scene.build();
        Self { scene, nodes }
    }
    fn hit(&self, o: Vec3, d: Vec3) -> Option<Hit> {
        let inv = reciprocal(d);
        let mut limit = f32::INFINITY;
        let mut hit = None;
        let mut idx = 0;
        while idx < self.nodes.len() {
            let b = &self.nodes[idx];
            let l = (Vec3::from(b.low) - o) * inv;
            let h = (Vec3::from(b.high) - o) * inv;
            if l.min(h).max_element().max(0.) > l.max(h).min_element().min(limit) {
                idx = b.skip as usize;
                continue;
            }
            idx += 1;
            if b.leaf == 0 {
                continue;
            }
            let s = &self.scene.items[b.leaf as usize - 1];
            let q = Quat::from_array(s.inverse.to_array());
            let p = q * (o - s.center.truncate());
            let ray = q * d;
            let iv = reciprocal(ray);
            let a = (-s.half.truncate() - p) * iv;
            let b = (s.half.truncate() - p) * iv;
            let near = a.min(b);
            let t = near.max_element();
            let far = a.max(b).min_element();
            if far < t.max(0.) || t >= limit {
                continue;
            }
            // A reflected ray starting inside an overlapping member is occluded.
            if t < 0. {
                return Some(Hit {
                    t: 0.,
                    n: Vec3::Y,
                    rho: Vec3::ZERO,
                });
            }
            let k = if near.x == t {
                0
            } else if near.y == t {
                1
            } else {
                2
            };
            let n = q.conjugate() * (Vec3::AXES[k] * -ray[k].signum());
            limit = t;
            hit = Some(Hit {
                t,
                n,
                rho: s.paint.truncate(),
            });
        }
        hit
    }
    fn path(&self, p: Vec3, n: Vec3, u: [f32; 4]) -> [Vec3; 2] {
        let d = cosine(n, u[0], u[1]);
        let Some(hit) = self.hit(p, d) else {
            return [exterior(d.y), Vec3::ZERO];
        };
        let next = cosine(hit.n, u[2], u[3]);
        let origin = p + d * hit.t + hit.n * 0.0001;
        if hit.rho != Vec3::ZERO && self.hit(origin, next).is_none() {
            [Vec3::ZERO, hit.rho * exterior(next.y)]
        } else {
            [Vec3::ZERO; 2]
        }
    }
}
fn cosine(n: Vec3, u: f32, v: f32) -> Vec3 {
    let (x, y) = n.any_orthonormal_pair();
    let (s, c) = (TAU * v).sin_cos();
    (x * c + y * s) * u.sqrt() + n * (1. - u).sqrt()
}
fn halton(mut i: usize, base: usize) -> f32 {
    let mut t = 1.;
    let mut value = 0.;
    while i > 0 {
        t /= base as f32;
        value += t * (i % base) as f32;
        i /= base;
    }
    value
}

// Offset the validation lattice in both axes and rotate the label samples.
fn stations(test: bool) -> Vec<(&'static str, Vec3, Vec3, bool)> {
    let mut out = vec![];
    let u = if test { 0.2 } else { 0.5 };
    let v = if test { 0.8 } else { 0.5 };
    for z in 0..18 {
        for x in 0..12 {
            let p = vec3(
                2.11 + (x as f32 + u) * 0.07,
                2.0451,
                8.8 + ((z as f32 + v) / 18. - 0.5) / 0.84,
            );
            out.push(("oak", p, Vec3::Y, test));
        }
    }
    // Radial material test points around the rye label. These measure incident
    // light before self-occlusion, tint, transmission or artistic contact patches.
    for y in 0..4 {
        for j in 0..24 {
            let (s, c) = (TAU * (j as f32 + u) / 24.).sin_cos();
            let n = vec3(c, 0., s);
            out.push((
                "label",
                vec3(2.60, 2.083 + 0.024 * (y as f32 + v - 0.5), 8.80) + 0.041 * n,
                n,
                test,
            ));
        }
    }
    out
}
fn sample(
    world: &World,
    points: &[[f32; 4]],
    i: usize,
    station: (&str, Vec3, Vec3, bool),
) -> Value {
    let (name, p, n, test) = station;
    let mut runs = vec![];
    for run in 0..2 {
        let shift = [11, 13, 17, 19].map(|base| halton(i + 1 + run * 997, base));
        let mut sum = [glam::DVec3::ZERO; 2];
        for sample in points {
            let u = std::array::from_fn(|k| (sample[k] + shift[k]).fract());
            let light = world.path(p, n, u);
            for k in 0..2 {
                sum[k] += light[k].as_dvec3();
            }
        }
        runs.push(sum.map(|x| (x / points.len() as f64).to_array()));
    }
    json!({"region":name,"p":p.to_array(),"n":n.to_array(),"test":test,"runs":runs})
}
pub fn run(args: &[String]) -> Result<(), Box<dyn Error>> {
    if args.len() != 2 {
        return Err("calibrate MEMBERS.json OUTPUT.json".into());
    }
    let rows: Vec<Member> = serde_json::from_slice(&fs::read(&args[0])?)?;
    if rows.len() != 7025 {
        return Err("Expected Western 9079 Occidental".into());
    }
    let mut scene = Scene::default();
    for r in rows {
        if r.broken {
            return Err("Expected intact room".into());
        }
        if r.kind == "glass" {
            continue;
        }
        let q = Quat::from_array(r.transform.q);
        let size = Vec3::from(r.size);
        if !q.is_normalized() || size.min_element() <= 0. {
            return Err("Bad member pose".into());
        }
        scene.add(
            r.transform.p.into(),
            size,
            q.normalize(),
            0.,
            paint(&r.wood),
        )
    }
    if scene.items.len() != 6939 {
        return Err("Unexpected solid count".into());
    }
    let world = World::new(scene);
    let points: Vec<_> = (1..=16384)
        .map(|i| [2, 3, 5, 7].map(|b| halton(i, b)))
        .collect();
    let mut sites = stations(false);
    sites.extend(stations(true));
    let rows = std::thread::scope(|scope| {
        let mut handles = vec![];
        for (chunk, group) in sites.chunks(156).enumerate() {
            let (w, set) = (&world, &points);
            handles.push(scope.spawn(move || {
                group
                    .iter()
                    .enumerate()
                    .map(|(i, &s)| sample(w, set, 156 * chunk + i, s))
                    .collect::<Vec<_>>()
            }));
        }
        handles
            .into_iter()
            .flat_map(|h| h.join().unwrap())
            .collect::<Vec<_>>()
    });
    let out =
        json!({"solids":world.scene.items.len(),"paths_per_run":points.len(),"stations":rows});
    let file = fs::File::create_new(&args[1])?;
    serde_json::to_writer(file, &out)?;
    println!(
        "{} receivers, two sets of {} paths",
        sites.len(),
        points.len()
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn thin_rotated_member_occludes_and_returns_a_bounce() {
        let mut sc = Scene::default();
        let q = Quat::from_rotation_z(0.4);
        sc.add(Vec3::Y, vec3(2., 0.02, 2.), q, 0., paint("floor"));
        sc.block(Vec3::Y * 3., Vec3::ONE, paint("stone"));
        let w = World::new(sc);
        let h = w.hit(Vec3::ZERO, Vec3::Y).unwrap();
        assert!((h.t - (1. - 0.01 / 0.4f32.cos())).abs() < 1e-5);
        assert!(h.n.distance(q * -Vec3::Y) < 1e-5);
        let [sky, bounce] = w.path(Vec3::ZERO, Vec3::Y, [0.; 4]);
        assert_eq!(sky, Vec3::ZERO);
        assert!(bounce.distance(vec3(0.37, 0.22, 0.12) * exterior(h.n.y)) < 1e-6);
        assert!(w.hit(Vec3::X * 3., Vec3::Y).is_none());
    }
    #[test]
    fn second_occluder_blocks_return() {
        let mut sc = Scene::default();
        for y in [-1., 1.] {
            sc.block(Vec3::Y * y, Vec3::splat(0.2), paint("floor"));
        }
        let w = World::new(sc);
        assert_eq!(w.path(Vec3::ZERO, Vec3::Y, [0.; 4]), [Vec3::ZERO; 2]);
        assert_eq!(
            w.path(Vec3::X, Vec3::Y, [0.; 4]),
            [exterior(1.), Vec3::ZERO]
        );
    }
    #[test]
    fn unit_cosine_hemisphere_and_disjoint_validation() {
        let a = stations(false);
        let b = stations(true);
        assert_eq!((a.len(), b.len()), (312, 312));
        for (_, p, n, test) in b {
            assert!(test && a.iter().all(|s| s.1.distance(p) > 0.001));
            let d = cosine(n, 0.75, 0.83);
            assert!(d.is_normalized() && (d.dot(n) - 0.5).abs() < 1e-5);
        }
    }
}
