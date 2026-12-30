//! Triangle lists in the same BVH as analytic objects. Positions are world
//! space. Each vertex fits in 16 bytes including a packed unit normal.
use super::scene::{Paint, Scene};
use bytemuck::{Pod, Zeroable};
use glam::{vec3, Quat, Vec3};
use std::f32::consts::TAU;

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub(super) struct Vertex {
    p: [f32; 3],
    normal: u32,
}
pub(super) type Triangle = [Vertex; 3];
impl Vertex {
    pub(super) fn new(p: Vec3, n: Vec3) -> Self {
        assert!(p.is_finite() && n.is_normalized());
        // Octahedral encoding, two signed normalized 16-bit components.
        let v = n / n.abs().element_sum();
        let enc = |x: f32, y: f32| {
            let q = if v.z < 0. {
                (1. - y.abs()) * if x < 0. { -1. } else { 1. }
            } else {
                x
            };
            (q * 32767.).round() as i16 as u16 as u32
        };
        Self {
            p: p.to_array(),
            normal: enc(v.x, v.y) | (enc(v.y, v.x) << 16),
        }
    }
}
impl Scene {
    fn facet(&mut self, vertices: Triangle, paint: Paint) {
        let [a, b, c] = vertices.map(|v| Vec3::from_array(v.p));
        assert!((b - a).cross(c - a).length_squared() > 1e-18);
        let low = a.min(b).min(c);
        let high = a.max(b).max(c);
        // Keep the index attached to the leaf through BVH sorting.
        self.add(
            (low + high) * 0.5,
            (high - low).max(Vec3::splat(0.00001)),
            Quat::IDENTITY,
            3.,
            paint,
        );
        self.items.last_mut().unwrap().half.w = self.triangles.len() as f32;
        self.triangles.push(vertices);
    }
    pub(super) fn grid(
        &mut self,
        cols: usize,
        rows: usize,
        paint: Paint,
        f: impl Fn(usize, usize) -> Vertex,
    ) {
        for j in 0..rows {
            for i in 0..cols {
                let (a, b, c, d) = (f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1));
                self.facet([a, b, c], paint);
                self.facet([a, c, d], paint);
            }
        }
    }
    /// Profile pairs are height and radius in millimetres, bottom to top.
    pub fn lathe(
        &mut self,
        p: Vec3,
        profile: &[(f32, f32)],
        sides: usize,
        flutes: f32,
        paint: Paint,
    ) {
        assert!(profile.len() >= 2 && sides >= 3);
        self.grid(sides, profile.len() - 1, paint, |i, j| {
            let theta = (i % sides) as f32 * TAU / sides as f32;
            let (sin, cos) = theta.sin_cos();
            let radial = vec3(cos, 0., sin);
            let (y, r) = profile[j];
            let (lo, a) = profile[j.saturating_sub(1)];
            let (hi, b) = profile[(j + 1).min(profile.len() - 1)];
            let (wave, t) = (theta * 12.).sin_cos();
            let radius = r * (1. + flutes * wave);
            let n =
                radial + Vec3::Y * ((a - b) / (hi - lo)) - vec3(-sin, 0., cos) * flutes * 12. * t;
            Vertex::new(p + (radial * radius + Vec3::Y * y) * 0.001, n.normalize())
        });
    }

    pub fn curtain(&mut self, base: Vec3, axis: Vec3, out: Vec3, h: f32) {
        let point = |u: f32, v: f32| {
            let fullness = (v - 0.38).abs();
            let width = 0.157 + 0.54 * fullness;
            let pleat = (u * TAU * 4. + v * 0.86).sin();
            base + axis * (0.065 - u * width) + Vec3::Y * (v * h + 0.032 + (1. - v) * 0.019 * pleat)
                - out * (0.229 + pleat * (0.019 + 0.034 * fullness) + 0.055 * (v * TAU).sin().abs())
        };
        self.grid(20, 7, [0.238, 0.009, 0.012, 19.], |i, j| {
            let (u, v) = (i as f32 / 20., j as f32 / 7.);
            let du = point(u + 0.001, v) - point(u - 0.001, v);
            let dv = point(u, v + 0.001) - point(u, v - 0.001);
            let normal = du.cross(dv).normalize();
            Vertex::new(
                point(u, v),
                if normal.dot(out) > 0. {
                    -normal
                } else {
                    normal
                },
            )
        });
    }
}

#[test]
fn triangle_bounds_survive_sorting() {
    let mut scene = Scene::default();
    scene.lathe(
        Vec3::ZERO,
        &[(0., 34.), (25., 42.), (51., 36.)],
        24,
        0.,
        super::scene::BRASS,
    );
    assert_eq!(scene.triangles.len(), 96);
    assert_eq!(std::mem::size_of::<Triangle>(), 48);
    let nodes = scene.build();
    assert_eq!(nodes.len(), 191);
    for s in &scene.items {
        for v in scene.triangles[s.half.w as usize] {
            let delta = (Vec3::from_array(v.p) - s.center.truncate()).abs();
            assert!(delta.cmple(s.half.truncate() + Vec3::splat(0.00001)).all());
        }
    }
}
