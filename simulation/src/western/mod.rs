//! Member-level structural replay. Coordinates are metres in building space,
//! forces are newtons. The immutable input has no access to recorded outcomes.
use crate::Ray;
use glam::{Mat3, Vec3};
use std::mem::size_of;
mod debris;
pub use debris::Piece;
mod import;
mod load;
mod shots;
#[cfg(test)]
mod tests;
use shots::Bullet;
pub use shots::Impact;

type Id = usize;

#[derive(Clone)]
struct Bearing {
    lower: Id,
    edge: usize,
    taps: [f64; 2],
}
#[derive(Clone)]
struct Incoming {
    upper: Id,
    edge: usize,
    t: f64,
}
#[derive(Clone)]
struct Member {
    name: Box<str>,
    center: Vec3,
    basis: Mat3,
    size: Vec3,
    collider: Vec3,
    axis: usize,
    upright: bool,
    grounded: bool,
    resistance: f64,
    weight: f64,
    capacity: Option<f64>,
    supports: Vec<Bearing>,
    incoming: Vec<Incoming>,
    touches: Vec<Id>,
    partners: Vec<Id>,
}
impl Member {
    fn direction(&self) -> Vec3 {
        self.basis.col(self.axis).normalize()
    }
    fn half(&self) -> f64 {
        self.size[self.axis] as f64 * 0.5
    }
    fn project(&self, p: Vec3) -> f64 {
        (((p - self.center).dot(self.direction())) as f64).clamp(-self.half(), self.half())
    }
}
#[derive(Clone)]
pub struct Building {
    members: Vec<Member>,
    edges: usize,
    radius: f32,
    translation: Vec3,
    rotation: Mat3,
    start_state: u64,
    joint: f64,
    uplift: f64,
    weakening: f64,
}
fn bytes<T>(v: &Vec<T>) -> usize {
    v.capacity() * size_of::<T>()
}
impl Building {
    pub fn len(&self) -> usize {
        self.members.len()
    }
    pub fn is_empty(&self) -> bool {
        self.members.is_empty()
    }
    pub fn bearings(&self) -> usize {
        self.edges
    }
    pub fn id(&self, i: Id) -> &str {
        &self.members[i].name
    }
    pub fn index(&self, name: &str) -> Option<Id> {
        self.members.iter().position(|m| &*m.name == name)
    }
    /// Intact collision box in world coordinates, with full side lengths.
    pub fn world_box(&self, i: usize) -> (Vec3, Mat3, Vec3) {
        let m = &self.members[i];
        (
            self.translation + self.rotation * m.center,
            self.rotation * m.basis,
            2. * m.collider,
        )
    }
    pub fn grounded(&self, i: Id) -> bool {
        self.members[i].grounded
    }
    pub fn allocated_bytes(&self) -> usize {
        size_of::<Self>()
            + bytes(&self.members)
            + self
                .members
                .iter()
                .map(|m| {
                    m.name.len()
                        + bytes(&m.supports)
                        + bytes(&m.incoming)
                        + bytes(&m.touches)
                        + bytes(&m.partners)
                })
                .sum::<usize>()
    }
    /// Set the rigid world transform and the post-construction random stream.
    pub fn placed(mut self, translation: Vec3, rotation: Mat3, start_state: u64) -> Self {
        assert!((rotation.transpose() * rotation).abs_diff_eq(Mat3::IDENTITY, 1e-5));
        self.translation = translation;
        self.rotation = rotation;
        self.start_state = start_state;
        self
    }
    pub fn spawn(&self) -> Instance<'_> {
        let mut house = Instance {
            b: self,
            random: debris::Stream(self.start_state),
            state: vec![State::default(); self.len()],
            flow: vec![0.; self.edges],
            changes: vec![],
            failures: vec![],
            pieces: vec![],
            hits: vec![],
            flight: None,
            tick: 0,
            next: None,
            rounds: 0,
        };
        for i in (0..self.len()).rev() {
            house.solve(i)
        }
        house
    }
}
#[derive(Clone, Default)]
struct State {
    load: f64,
    util: f64,
    cut: f64,
    loss: f64,
    broken: bool,
    unsupported: bool,
    dirty: bool,
}
impl State {
    fn gone(&self) -> bool {
        self.broken || self.unsupported
    }
}
#[derive(Clone)]
pub struct Instance<'a> {
    b: &'a Building,
    random: debris::Stream,
    state: Vec<State>,
    flow: Vec<f64>,
    changes: Vec<Id>,
    failures: Vec<(u32, Id)>,
    pieces: Vec<Piece>,
    hits: Vec<Impact>,
    flight: Option<Bullet>,
    tick: u32,
    next: Option<u32>,
    rounds: u32,
}
impl Instance<'_> {
    pub fn allocated_bytes(&self) -> usize {
        size_of::<Self>()
            + bytes(&self.state)
            + bytes(&self.flow)
            + bytes(&self.changes)
            + bytes(&self.failures)
            + bytes(&self.pieces)
            + bytes(&self.hits)
    }
    pub fn in_flight(&self) -> bool {
        self.flight.is_some()
    }
    pub fn impacts(&self) -> &[Impact] {
        &self.hits
    }
    pub fn failures(&self) -> &[(u32, Id)] {
        &self.failures
    }
    pub fn pieces(&self) -> &[Piece] {
        &self.pieces
    }
    pub fn losses(&self) -> impl Iterator<Item = (Id, Id)> + '_ {
        self.b.members.iter().enumerate().flat_map(move |(i, m)| {
            m.supports.iter().filter_map(move |s| {
                (self.state[i].broken || self.state[s.lower].broken).then_some((i, s.lower))
            })
        })
    }
    pub fn load(&self, i: Id) -> (f64, f64) {
        let s = &self.state[i];
        (s.load, s.util)
    }
    fn snap(&mut self, i: Id, cut: f64) {
        if self.state[i].broken {
            return;
        }
        self.state[i].broken = true;
        self.failures.push((self.tick, i));
        self.changes.push(i);
        self.separate(i, cut);
    }

    // A direct break command is distinct from ballistic damage.
    pub fn release(&mut self, ids: &[Id]) {
        for &i in ids {
            self.snap(i, 0.);
        }
        self.rounds = 0;
        self.round(true);
    }
    fn round(&mut self, immediate: bool) {
        self.next = None;
        self.update();
        let mut worst = None;
        let mut score = 0;
        for (i, s) in self.state.iter().enumerate() {
            if !s.gone() && s.util > 1. {
                let key = (s.util * 1e9).round() as u64;
                if key > score
                    || (key == score && worst.is_some_and(|j| self.b.id(i) < self.b.id(j)))
                {
                    worst = Some(i);
                    score = key;
                }
            }
        }
        if let Some(i) = worst {
            self.snap(i, self.state[i].cut);
            // Western allows one immediate round and at most 64 queued rounds.
            // Leave pending changes pending at that boundary.
            if self.rounds < 64 {
                let n = self.mark();
                self.next = Some(self.tick + u32::from(immediate) + 1 + n as u32 / 200);
            }
        }
    }
    /// Advance one 60 Hz tick. This replay supports one projectile in flight.
    pub fn step(&mut self, fire: Option<Ray>) {
        if let Some(ray) = fire {
            assert!(self.flight.is_none());
            self.flight = Some(Bullet::new(ray));
        }
        if let Some(b) = self.flight.take() {
            self.advance(b)
        }
        if self.next == Some(self.tick) {
            self.rounds += 1;
            self.round(false);
        }
        self.tick += 1;
    }
}
