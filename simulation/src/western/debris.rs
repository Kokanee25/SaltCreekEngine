//! State at separation, before a physics backend integrates contacts.
use super::*;

// PCG-XSH-RR 64/32, default Godot stream. Resume the state measured
// after construction, since construction consumes an unknown number of draws.
#[derive(Clone)]
pub(super) struct Stream(pub u64);
impl Stream {
    fn draw(&mut self) -> u32 {
        let x = self.0;
        self.0 = x
            .wrapping_mul(6364136223846793005)
            .wrapping_add(2 * 1442695040888963407 + 1);
        ((((x >> 18) ^ x) >> 27) as u32).rotate_right((x >> 59) as u32)
    }
    fn signed(&mut self) -> f32 {
        let bits = self.draw();
        if bits == 0 {
            return -1.;
        }
        let frac = (self.draw() | 0x80000001) as f32;
        frac * 2_f32.powi(-31 - bits.leading_zeros() as i32) - 1.
    }
}

#[derive(Clone, Debug)]
pub struct Piece {
    pub source: usize,
    pub tick: u32,
    pub size: Vec3,
    pub mass: f32,
    /// Pose and velocities are in world space.
    pub center: Vec3,
    pub basis: Mat3,
    pub linear: Vec3,
    pub angular: Vec3,
}

impl Instance<'_> {
    pub(super) fn separate(&mut self, i: Id, cut: f64) {
        let m = &self.b.members[i];
        let mass = m.weight / 9.81;
        let basis = self.b.rotation * m.basis;
        let center = self.b.translation + self.b.rotation * m.center;
        let intact = Piece {
            source: i,
            tick: self.tick,
            size: m.size,
            mass: mass.max(0.3) as f32,
            center,
            basis,
            linear: Vec3::ZERO,
            angular: Vec3::ZERO,
        };
        if m.half() < 0.2 || cut.abs() > m.half() - 0.1 {
            self.pieces.push(intact);
            return;
        }
        for side in [-1., 1.] {
            let length = m.half() - side * cut;
            let mut piece = intact.clone();
            piece.size[m.axis] = length as f32;
            piece.mass = (mass * length / (2. * m.half())).max(0.2) as f32;
            piece.center += basis.col(m.axis) * (side * (m.half() - length * 0.5)) as f32;
            let dir = Vec3::new(self.random.signed(), 0., self.random.signed()).normalize_or_zero();
            let spin = Vec3::Y.cross(dir);
            if m.upright && side > 0. {
                piece.center += dir * m.size.min_element() * 0.7 + Vec3::Y * 0.01;
                piece.basis = Mat3::from_axis_angle(spin, 10_f32.to_radians()) * basis;
            }
            piece.linear = dir * if side < 0. { 0.18 } else { 0.6 };
            piece.angular = basis.x_axis.cross(Vec3::Y) * (-0.4 * side as f32) + spin * 0.9;
            self.pieces.push(piece);
        }
    }
}
