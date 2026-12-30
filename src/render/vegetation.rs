//! Fixed-seed riparian cottonwoods and dry bunchgrass. Distances are metres.
use super::scene::Scene;
use glam::{vec3, Quat, Vec3};
use std::f32::consts::TAU;

fn radial(a: f32) -> Vec3 {
    vec3(a.cos(), 0., a.sin())
}
const BARK: [f32; 4] = [0.082, 0.056, 0.042, 21.];

impl Scene {
    fn branch(&mut self, a: Vec3, b: Vec3, width: f32) {
        let extend = (b - a).normalize() * width * 0.23;
        self.line(a - extend, b + extend, width, width, BARK, true);
    }
    pub(super) fn cottonwoods(&mut self) {
        let mut state = 51882u32;
        let mut rand = || {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            (state >> 8) as f32 / 16777216.
        };
        for (x, z, height, gold) in [
            (-5.1, -2.45, 12.4, 0.49),
            (-10., 2.7, 6.1, 0.09),
            (-17., -2.4, 8.6, 0.82),
            (21.9, 0.7, 11.6, 0.18),
            (23.7, 10., 9., 0.72),
            (18.2, 23., 8.4, 0.16),
            (-27., 9., 6.6, 0.47),
            (-31., 5., 9.8, 0.31),
            (21., 29., 10., 0.58),
        ] {
            let root = vec3(x, -0.05, z);
            let lean = radial(rand() * TAU) * height * 0.045;
            let fork = root + lean * 0.32 + Vec3::Y * height * 0.187;
            self.branch(root, fork, height * 0.043);
            for k in 0..7 {
                let foot = root + radial(k as f32 * 0.9) * height * (0.043 + rand() * 0.042);
                self.branch(foot, root.lerp(fork, 0.13 + rand() * 0.22), height * 0.016);
            }
            // Three distinct leaders, with the lower limbs spreading furthest.
            let phase = rand() * TAU;
            for j in 0..3 {
                let a = phase + 2.1 * j as f32;
                let spread = radial(a);
                let elbow = fork
                    + (spread * (0.065 + rand() * 0.083) + Vec3::Y * (0.13 + rand() * 0.116))
                        * height;
                let leader =
                    elbow + lean + (spread * 0.044 + Vec3::Y * (0.19 + rand() * 0.13)) * height;
                let bend = fork.lerp(elbow, 0.55) + radial(a + 1.1) * height * 0.026;
                self.branch(fork, bend, height * 0.026);
                self.branch(bend, elbow, height * 0.021);
                self.branch(elbow, leader, height * 0.015);
                for i in 0..5 {
                    let t = (i as f32 + rand()) / 5.;
                    let start = elbow.lerp(leader, t);
                    let angle = a + (i % 2) as f32 * 2.15 - 1.08 + rand() * 0.85;
                    let out = radial(angle);
                    let joint = start
                        + (out * (0.146 - 0.099 * t) + Vec3::Y * (rand() * 0.083 + 0.028)) * height;
                    self.branch(start, joint, height * 0.0085);
                    for k in 0..3 {
                        let dir = radial(angle + k as f32 * 1.31 - 1.58 + rand() * 0.53);
                        let tip = joint
                            + (dir * (0.052 + rand() * 0.117) + Vec3::Y * (0.047 + rand() * 0.133))
                                * height;
                        self.branch(joint, tip, height * 0.0038);
                        let warmth = (gold + rand() * 0.86 - 0.43_f32).clamp(0., 1.);
                        for l in 0..4 {
                            let twig = radial(rand() * TAU);
                            let p = tip.lerp(joint, l as f32 * 0.19);
                            let end = p
                                + (twig * (0.02 + rand() * 0.064)
                                    + Vec3::Y * (rand() * 0.098 - 0.019))
                                    * height;
                            self.branch(p, end, height * 0.0016);
                            let leaf = vec3(0.047, 0.092, 0.016)
                                .lerp(vec3(0.38, 0.204, 0.014), warmth)
                                * (0.67 + rand() * 0.53);
                            let rotation = Quat::from_rotation_y(rand() * TAU)
                                * Quat::from_rotation_z(rand() * 1.6 - 0.8);
                            let size = vec3(1.23, 0.48, 0.87) * height * (0.045 + rand() * 0.085);
                            self.add(end, size, rotation, 2., leaf.extend(20.).to_array());
                            if height > 7. {
                                let axis = rotation * Vec3::X;
                                for side in [-1., 1.] {
                                    let r = Quat::from_rotation_y(side * 1.07) * rotation;
                                    let offset = axis * size.x * side * 0.39 + twig * size.z * 0.25;
                                    self.add(
                                        end + offset,
                                        size * 0.64,
                                        r,
                                        2.,
                                        (leaf * (0.88 + 0.22 * side)).extend(20.).to_array(),
                                    );
                                }
                            }
                        }
                    }
                }
            }
        }
        // Leave the wagon ruts, steps and walk clear.
        for i in 0..106 {
            let p = if i < 61 {
                vec3(-1.9 - rand() * 7., -0.032, -4.3 + rand() * 5.)
            } else {
                vec3(17.8 + rand() * 5., -0.032, -4.3 + rand() * 6.)
            };
            let size = 0.075 + rand().powi(2) * 0.46;
            for _ in 0..16 {
                let dir = radial(rand() * TAU);
                let tip =
                    p + (dir * (0.19 + rand() * 0.62) + Vec3::Y * (0.21 + rand() * 0.83)) * size;
                let base = p + dir * 0.17 * size;
                let straw = [0.22 + 0.18 * rand(), 0.154 + 0.1 * rand(), 0.048, 0.];
                self.add(
                    (base + tip) * 0.5,
                    vec3(0.019, base.distance(tip), 0.009),
                    Quat::from_rotation_arc(Vec3::Y, (tip - base).normalize()),
                    2.,
                    straw,
                );
            }
        }
    }
}
#[test]
fn repeatable_grove_with_bounded_upload() {
    let mut a = Scene::default();
    let mut b = Scene::default();
    a.cottonwoods();
    b.cottonwoods();
    assert!(a.items.len() < 9000);
    assert!(a.items.iter().filter(|s| s.paint.w == 20.).count() > 1000);
    assert_eq!(
        bytemuck::cast_slice::<_, u8>(&a.items),
        bytemuck::cast_slice::<_, u8>(&b.items)
    );
}
