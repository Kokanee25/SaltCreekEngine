//! Displaced wagon road in metres, with the wheel channels sampled more
//! finely than the shoulders. The rest of the lot stays at grade.
use super::{
    mesh::Vertex,
    scene::{Paint, Scene},
};
use glam::{vec3, Quat, Vec3};

const SOIL: Paint = [0.48, 0.295, 0.155, 6.];
const GRADE: f32 = -0.02;
const LEFT: f32 = -14.;
const RIGHT: f32 = 26.;
const FAR: f32 = -13.;
pub(super) const NEAR: f32 = -4.;
const COLS: usize = 96;
const CENTER: f32 = -6.8;
const TRACKS: [f32; 4] = [-0.76, -0.28, 0.76, 1.24];

// The same four track centres guide the dry and compacted soil in trace.wgsl.
fn bend(x: f32) -> f32 {
    -0.28 * (x * 0.27).sin() + 0.064 * (x * 0.93).sin()
}
fn profile(x: f32, z: f32) -> f32 {
    let q = z - CENTER - bend(x);
    let fade = ((x - LEFT).min(RIGHT - x) * 0.35).clamp(0., 1.)
        * ((z - FAR).min(NEAR - z) * 1.35).clamp(0., 1.);
    let mut h = 0.027 * (x * 0.82 + z * 1.17).sin() * (z * 1.68 - x * 0.27).sin()
        + 0.012 * (x * 3.4 - z * 1.9).sin() * (x * 1.76 + z * 4.3).cos();
    for (k, track) in TRACKS.iter().enumerate() {
        let phase = x * 1.43 + k as f32 * 9.4;
        let drift = 0.021 * (x * 4.45 + k as f32 * 2.33).sin();
        let d = (q - track - drift).abs();
        let depth = if k % 2 == 0 { 0.082 } else { 0.054 };
        let width = 0.087 + 0.017 * phase.cos();
        let groove = (-(d / width).powi(2)).exp();
        let bank = (-((d - 0.154) / 0.059).powi(2)).exp();
        h += (1. + 0.27 * phase.sin())
            * ((0.022 + 0.014 * (x * 6.9 + z * 10.1).cos()) * bank - depth * groove);
    }
    GRADE + h * fade
}
fn rows() -> Vec<f32> {
    let mut r = vec![FAR, -11., -9.5, -8.6, -8.1, -6.58, -5.04, NEAR];
    for t in TRACKS {
        for d in [-0.17, -0.092, 0., 0.092, 0.17] {
            r.push(CENTER + t + d);
        }
    }
    r.sort_by(f32::total_cmp);
    r
}
fn point(x: f32, row: f32) -> Vec3 {
    let z = row + bend(x) * ((row - FAR).min(NEAR - row) * 0.85).clamp(0., 1.);
    vec3(x, profile(x, z), z)
}
impl Scene {
    pub(super) fn dirt_lot(&mut self, left: f32, right: f32, lo: f32, hi: f32) {
        self.block(
            vec3((left + right) * 0.5, GRADE - 0.12, (lo + hi) * 0.5),
            vec3(right - left, 0.24, hi - lo),
            SOIL,
        );
    }
    pub(super) fn road(&mut self) {
        self.dirt_lot(-210., 210., -210., FAR);
        self.dirt_lot(-210., LEFT, FAR, NEAR);
        self.dirt_lot(RIGHT, 210., FAR, NEAR);
        let rows = rows();
        let dx = (RIGHT - LEFT) / COLS as f32;
        let pos = |i: usize, j: usize| point(LEFT + i as f32 * dx, rows[j]);
        self.grid(COLS, rows.len() - 1, SOIL, |i, j| {
            let p = pos(i, j);
            let (x, z) = (p.x, p.z);
            let d = 0.042;
            let n = vec3(
                profile(x - d, z) - profile(x + d, z),
                2. * d,
                profile(x, z - d) - profile(x, z + d),
            );
            Vertex::new(p, n.normalize())
        });
        // Set pebbles on the actual triangulation. Its diagonal runs from
        // (i,j) to (i+1,j+1), even where the road curves.
        let mut state = 0xb9a44732u32;
        let mut random = || {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            (state >> 8) as f32 / 16777216.
        };
        for _ in 0..1120 {
            let i = (random() * COLS as f32) as usize;
            let j = (random() * (rows.len() - 1) as f32) as usize;
            let a = random();
            let b = random();
            let mid = if a > b { pos(i + 1, j) } else { pos(i, j + 1) };
            let p =
                pos(i, j) * (1. - a.max(b)) + mid * (a - b).abs() + pos(i + 1, j + 1) * a.min(b);
            let s = 0.016 + 0.083 * random().powi(3);
            let tint = 0.09 + random() * 0.28;
            let q = Quat::from_rotation_y(random() * std::f32::consts::TAU)
                * Quat::from_rotation_x(random() * 0.7);
            self.add(
                p,
                vec3(1., 0.48, 0.74) * s,
                q,
                2.,
                [tint, tint * 0.74, tint * 0.53, 22.],
            );
        }
        // Rough rails and windblown bunchgrass on the opposite verge.
        let wood = [0.192, 0.112, 0.061, 1.];
        let mut last = Vec3::ZERO;
        for i in 0..15 {
            let p = vec3(12. - i as f32 * 2.51, 0., -12.3 + random() * 0.23);
            let top = p + vec3(
                random() * 0.10 - 0.05,
                1.08 + random() * 0.21,
                random() * 0.13 - 0.065,
            );
            self.beam(p - Vec3::Y * 0.12, top, 0.138, wood);
            if i > 0 && i != 8 {
                for y in [0.26, 0.61] {
                    let shift = vec3(0., -y, 0.089);
                    self.line(last + shift, top + shift, 0.115, 0.059, wood, false);
                }
            }
            last = top;
        }
        for _ in 0..117 {
            let x = 15. - random() * 36.;
            let z = -11.8 + random() * 1.81;
            let base = vec3(x, profile(x, z) - 0.061, z);
            let h = 0.18 + 0.52 * random().powi(2);
            for _ in 0..8 {
                let tip = vec3(random() - 0.5, 0.34 + random() * 0.82, random() - 0.5) * h;
                self.beam(
                    base + tip * vec3(0.33, 0., 0.33),
                    base + tip,
                    0.014,
                    [0.205 + 0.14 * random(), 0.154 + 0.08 * random(), 0.049, 0.],
                );
            }
        }
    }
}
#[test]
fn road_meets_grade_and_dips_between_banks() {
    let r = rows();
    for i in 0..=COLS {
        let x = LEFT + (RIGHT - LEFT) * i as f32 / COLS as f32;
        for pair in r.windows(2) {
            let a = point(x, pair[0]);
            let b = point(x, pair[1]);
            assert!(a.z < b.z && a.y.is_finite() && b.y.is_finite());
            if i == 0 || i == COLS {
                assert_eq!((a.y, b.y), (GRADE, GRADE));
            }
        }
        assert_eq!(point(x, FAR), vec3(x, GRADE, FAR));
        assert_eq!(point(x, NEAR), vec3(x, GRADE, NEAR));
        if x > LEFT + 3. && x < RIGHT - 3. {
            for track in TRACKS {
                let z = CENTER + bend(x) + track;
                let shoulder = (profile(x, z - 0.16) + profile(x, z + 0.16)) * 0.5;
                assert!(profile(x, z) + 0.025 < shoulder);
            }
        }
    }
}
