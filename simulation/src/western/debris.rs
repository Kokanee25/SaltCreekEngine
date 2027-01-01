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
    /// A split compound retains its launch slot for replay identity only.
    pub retired: bool,
    pub source: usize,
    /// Whole members sharing a rigid transform. Empty for snapped fragments.
    pub group: Vec<usize>,
    pub tick: u32,
    /// For a group this is the root box only. Use Building::world_box on
    /// every member to construct the compound in its initial transform.
    pub size: Vec3,
    pub mass: f32,
    /// Pose and velocities are in world space.
    pub center: Vec3,
    pub basis: Mat3,
    pub linear: Vec3,
    pub angular: Vec3,
}

impl Instance<'_> {
    /// Drain complete connected components. The per-round budget limits
    /// starts, never cuts a connected assembly into artificial fragments.
    pub(super) fn drop_unsupported(&mut self) -> bool {
        if self.falling.is_empty() {
            return false;
        }
        let mut left = vec![false; self.state.len()];
        for &i in &self.falling {
            left[i] = true;
        }
        let mut removed = 0;
        for &root in &self.falling {
            if removed >= 40 {
                break;
            }
            if !left[root] {
                continue;
            }
            let mut stack = vec![root];
            let mut group = vec![];
            let mut weight = 0.;
            left[root] = false;
            while let Some(i) = stack.pop() {
                let m = &self.b.members[i];
                for &j in &m.touches {
                    if std::mem::take(&mut left[j]) {
                        stack.push(j);
                    }
                }
                group.push(i);
                weight += m.weight;
                self.state[i].broken = true;
                self.failures.push((self.tick, i));
                self.changes.push(i);
            }
            removed += group.len();
            let (center, _, size) = self.b.world_box(root);
            self.pieces.push(Piece {
                retired: false,
                source: root,
                group,
                tick: self.tick,
                size,
                center,
                basis: Mat3::IDENTITY,
                linear: Vec3::ZERO,
                angular: Vec3::ZERO,
                mass: (weight / 9.81).max(0.3) as f32,
            });
        }
        self.falling.retain(|&i| left[i]);
        self.dropped += removed;
        removed > 0
    }

    /// Joules required to exceed this member's toughness. Detached members
    /// cannot be struck again. Use authored volume, not the collision box.
    pub fn impact_threshold(&self, id: usize, toughness: f32) -> Option<f32> {
        (!self.state[id].gone()).then(|| toughness * self.b.members[id].size.element_product())
    }

    /// Apply new contacts after the physics step. The adapter reports
    /// contact-normal energy in joules and the incoming velocity in m/s.
    /// One solve for the batch avoids mutating bodies inside callbacks.
    pub fn land(&mut self, contacts: &[(usize, f32, Vec3)], toughness: f32) {
        assert!(toughness.is_finite() && toughness > 0.);
        let before = self.failures.len();
        for &(id, energy, velocity) in contacts {
            assert!(energy.is_finite() && velocity.is_finite());
            if !self
                .impact_threshold(id, toughness)
                .is_some_and(|limit| energy > limit)
            {
                continue;
            }
            let first = self.pieces.len();
            self.snap(id, 0.);
            for piece in &mut self.pieces[first..] {
                piece.linear += 0.3 * velocity;
            }
            self.struck += 1;
        }
        // A landing invalidates a queued analysis. Keep its deadline and
        // pending changes so step() can replace it before applying any loads.
        if before != self.failures.len() && self.next.is_none() {
            self.round(true);
        }
    }

    /// Replace a detached compound with its original members, at the current
    /// body origin. Velocities use the post-solver motion, never the incoming
    /// impact energy a second time. No new structural failures are recorded.
    pub fn disassemble(
        &mut self,
        slot: usize,
        origin: Vec3,
        rotation: Mat3,
        velocity: Vec3,
        spin: Vec3,
    ) -> bool {
        let Some(parent) = self.pieces.get_mut(slot) else {
            return false;
        };
        if parent.retired || parent.group.len() < 2 {
            return false;
        }
        let weight: f64 = parent.group.iter().map(|&i| self.b.members[i].weight).sum();
        if weight <= 0. || parent.group.iter().any(|&i| self.b.members[i].weight <= 0.) {
            return false;
        }
        let mut com = Vec3::ZERO;
        let mut children = Vec::with_capacity(parent.group.len());
        for &i in &parent.group {
            let (at, basis, size) = self.b.world_box(i);
            let share = (self.b.members[i].weight / weight) as f32;
            let center = origin + rotation * (at - parent.center);
            com += center * share;
            children.push(Piece {
                source: i,
                group: vec![],
                retired: false,
                tick: self.tick,
                size,
                mass: parent.mass * share,
                center,
                basis: rotation * basis,
                linear: velocity,
                angular: spin,
            });
        }
        for p in &mut children {
            p.linear += spin.cross(p.center - com)
        }
        parent.retired = true;
        self.pieces.extend(children);
        true
    }

    /// Experimental full-length split at a recorded impact. Fracture work
    /// is J/m² of new crack plane, supplied explicitly until calibrated.
    /// Split across the wider transverse dimension, retaining the grain axis.
    pub fn split_from_hit(&mut self, hit: usize, work_per_area: f32) -> bool {
        assert!(work_per_area.is_finite() && work_per_area > 0.);
        let Some(h) = self.hits.get(hit) else {
            return false;
        };
        let i = h.member;
        let m = &self.b.members[i];
        if !m.timber || self.state[i].gone() {
            return false;
        }
        let mut width = (m.axis + 1) % 3;
        let mut thick = (m.axis + 2) % 3;
        if m.size[width] < m.size[thick] {
            std::mem::swap(&mut width, &mut thick)
        }
        let work = m.size[m.axis] * m.size[thick] * work_per_area;
        let energy = (h.before - h.after) as f32;
        let cut = 0.5 * (h.entry[width] + h.exit[width]);
        let half = 0.5 * m.size[width];
        if energy < work || half - cut.abs() < 0.005 || m.weight <= 0. {
            return false;
        }
        let mass = (m.weight / 9.81) as f32;
        let basis = self.b.rotation * m.basis;
        let origin = self.b.translation + self.b.rotation * m.center;
        let normal = basis.col(width);
        let left = (half + cut) / (2. * half);
        // Equal and opposite impulses. Spend at most 1% of surplus energy.
        let reduced = mass * left * (1. - left);
        let impulse = (0.02 * (energy - work) * reduced).sqrt();
        for sign in [-1., 1.] {
            let mut size = m.size;
            size[width] = half - sign * cut;
            let kg = mass * size[width] / m.size[width];
            self.pieces.push(Piece {
                retired: false,
                source: i,
                group: vec![],
                tick: self.tick,
                size,
                mass: kg,
                center: origin + normal * (cut + sign * half) * 0.5,
                basis,
                linear: normal * (sign * impulse / kg),
                angular: Vec3::ZERO,
            });
        }
        self.state[i].broken = true;
        self.failures.push((self.tick, i));
        self.changes.push(i);
        self.round(true);
        true
    }

    pub(super) fn separate(&mut self, i: Id, cut: f64) {
        let m = &self.b.members[i];
        let mass = m.weight / 9.81;
        let basis = self.b.rotation * m.basis;
        let center = self.b.translation + self.b.rotation * m.center;
        let intact = Piece {
            retired: false,
            source: i,
            group: Vec::new(),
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
