//! Offline diffuse sunlight only. Independent BVH visibility, no voxel inputs.
use super::{cosine, halton, paint, Member, Scene, World};
use glam::{Quat, Vec3};
use serde::Deserialize;
use std::{error::Error, fs, io::Write, path::Path};

#[derive(Deserialize)]
struct Frame {
    members: Vec<Member>,
    direction: [f32; 3],
    radiance: [f32; 3],
    width: usize,
    height: usize,
    spp: usize,
}
fn bounce(world: &World, p: Vec3, d: Vec3, sun: Vec3) -> Vec3 {
    let Some(h) = world.hit(p, d) else {
        return Vec3::ZERO;
    };
    let cosine = h.n.dot(sun);
    if cosine <= 0. || h.rho == Vec3::ZERO {
        return Vec3::ZERO;
    }
    let hit = p + h.t * d + 0.0001 * h.n;
    if world.hit(hit, sun).is_some() {
        Vec3::ZERO
    } else {
        h.rho * cosine
    }
}

// The shared first hit comes from Godot. Integrate a cosine-distributed ray
// to the next surface, then connect it to the sun if it is visible there.
fn solve(world: &World, sun: Vec3, energy: Vec3, points: &mut [[f32; 16]], spp: usize) {
    let seq: Vec<_> = (1..=spp / 2)
        .map(|i| [halton(i, 2), halton(i, 3)])
        .collect();
    let chunk = points.len().div_ceil(4);
    std::thread::scope(|scope| {
        for (group, rows) in points.chunks_mut(chunk).enumerate() {
            let seq = &seq;
            scope.spawn(move || {
                for (offset, row) in rows.iter_mut().enumerate() {
                    if row[3] == 0. {
                        continue;
                    }
                    let n = Vec3::from_slice(&row[4..7]).normalize();
                    // Depth reconstruction differs from the box faces by several
                    // millimetres. Start outside the face, below a board thickness.
                    let p = Vec3::from_slice(&row[..3]) + 0.012 * n;
                    let mut sums = [Vec3::ZERO; 2];
                    for (k, sum) in sums.iter_mut().enumerate() {
                        let i = group * chunk + offset + 1 + 65537 * k;
                        let (u, v) = (halton(i, 5), halton(i, 7));
                        for [a, b] in seq {
                            *sum +=
                                bounce(world, p, cosine(n, (a + u).fract(), (b + v).fract()), sun);
                        }
                    }
                    let result = energy * (sums[0] + sums[1]) / spp as f32;
                    row[12..15].copy_from_slice(&result.to_array());
                    row[15] = (energy * (sums[0] - sums[1]))
                        .dot(Vec3::new(0.2126, 0.7152, 0.0722))
                        .abs()
                        / spp as f32;
                }
            });
        }
    });
}

pub fn run(args: &[String]) -> Result<(), Box<dyn Error>> {
    if args.len() != 1 {
        return Err("sun-reference DIRECTORY".into());
    }
    let root = Path::new(&args[0]);
    let frame: Frame = serde_json::from_slice(&fs::read(root.join("scene.json"))?)?;
    let sun = Vec3::from(frame.direction);
    let energy = Vec3::from(frame.radiance);
    let mut scene = Scene::default();
    if !sun.is_normalized()
        || sun.y <= 0.
        || !energy.is_finite()
        || energy.min_element() <= 0.
        || !matches!(frame.spp, 64 | 512)
        || !matches!((frame.width, frame.height), (768, 432) | (1280, 720))
    {
        return Err("unexpected lighting or sample settings".into());
    }
    for m in frame.members {
        if m.broken || m.kind == "glass" {
            continue;
        }
        let q = Quat::from_array(m.transform.q);
        let size = Vec3::from(m.size);
        if !q.is_normalized() || size.min_element() <= 0. {
            return Err("invalid solid".into());
        }
        scene.add(
            m.transform.p.into(),
            size,
            q.normalize(),
            0.,
            paint(&m.wood),
        )
    }
    if scene.items.is_empty() {
        return Err("empty scene".into());
    }
    let world = World::new(scene);
    let bytes = fs::read(root.join("samples.bin"))?;
    if bytes.len() != frame.width * frame.height {
        return Err("sample buffer length".into());
    }
    let mut points: Vec<[f32; 16]> = bytes
        .chunks_exact(64)
        .map(|s| bytemuck::pod_read_unaligned(s))
        .collect();
    if points.iter().any(|r| {
        !r.iter().all(|x| x.is_finite())
            || (r[3] != 0. && (r[3] != 1. || !Vec3::from_slice(&r[4..7]).is_normalized()))
    }) {
        return Err("invalid receiver".into());
    }
    solve(&world, sun, energy, &mut points, frame.spp);
    println!(
        "{} solids, {} sites at {} spp",
        world.scene.items.len(),
        points.iter().filter(|r| r[3] > 0.).count(),
        frame.spp
    );
    fs::File::create_new(root.join("traced.bin"))?.write_all(bytemuck::cast_slice(&points))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sun_visibility_and_cosine() {
        let mut s = Scene::default();
        s.block(Vec3::ZERO, Vec3::new(10., 0.1, 10.), paint("floor"));
        let d = Vec3::new(0.6, 0.8, 0.);
        let w = World::new(s);
        let rho = Vec3::new(0.37, 0.22, 0.12);
        assert!(bounce(&w, Vec3::Y, -Vec3::Y, d).distance(0.8 * rho) < 1e-6);
        assert_eq!(bounce(&w, Vec3::Y, -Vec3::Y, -d), Vec3::ZERO);
        assert_eq!(bounce(&w, Vec3::Y, Vec3::Y, d), Vec3::ZERO);
        let mut s = w.scene;
        s.block(Vec3::new(0.6, 0.85, 0.), Vec3::splat(0.12), paint("iron"));
        assert_eq!(bounce(&World::new(s), Vec3::Y, -Vec3::Y, d), Vec3::ZERO)
    }
    #[test]
    fn uniform_plane_returns_albedo() {
        let mut s = Scene::default();
        s.block(Vec3::ZERO, Vec3::new(10000., 0.1, 10000.), paint("floor"));
        let w = World::new(s);
        let mut r = [[0.; 16]; 2];
        r[0][1] = 1.;
        r[0][3] = 1.;
        r[0][5] = -1.;
        solve(&w, Vec3::Y, Vec3::ONE, &mut r, 64);
        assert!(Vec3::from_slice(&r[0][12..]).distance(Vec3::new(0.37, 0.22, 0.12)) < 1e-5);
        assert_eq!(r[1], [0.; 16]);
    }
}
