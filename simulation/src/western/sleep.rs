//! Optional headless host. A pristine structure holds no mutable member or
//! bearing arrays. Wake before a player approaches to move first-use work
//! off the shot tick. A sleeping damaged structure keeps all of its history.
use super::*;

pub struct Sleeper<'a> {
    building: &'a Building,
    instance: Option<Box<Instance<'a>>>,
    idle_ticks: u32,
    sleeping: bool,
}

impl<'a> Sleeper<'a> {
    pub fn new(building: &'a Building) -> Self {
        Self {
            building,
            instance: None,
            idle_ticks: 0,
            sleeping: true,
        }
    }
    pub fn sleeping(&self) -> bool {
        self.sleeping
    }
    /// Retained host and mutable arrays. Count the borrowed Building separately.
    pub fn allocated_bytes(&self) -> usize {
        size_of::<Self>() + self.instance.as_ref().map_or(0, |h| h.allocated_bytes())
    }
    pub fn wake(&mut self) -> &mut Instance<'a> {
        let h = self
            .instance
            .get_or_insert_with(|| Box::new(self.building.spawn()));
        h.tick = h
            .tick
            .checked_add(std::mem::take(&mut self.idle_ticks))
            .expect("tick overflow");
        self.sleeping = false;
        h
    }
    /// The host must confirm debris and any external work are quiet.
    pub fn try_sleep(&mut self, external_quiet: bool) -> bool {
        if !external_quiet {
            return false;
        }
        if let Some(h) = self.instance.as_ref() {
            if h.in_flight() || h.pending() || h.residual() != (0, 0) {
                return false;
            }
            if h.failures.is_empty() && h.hits.is_empty() {
                self.idle_ticks = h.tick;
                self.instance = None;
            }
        }
        self.sleeping = true;
        true
    }
    /// A new shot wakes a sleeping building on this tick. Call wake()
    /// explicitly before other changes, including incoming debris contacts.
    pub fn step(&mut self, fire: Option<Ray>) {
        if self.sleeping && fire.is_none() {
            self.idle_ticks = self.idle_ticks.checked_add(1).expect("tick overflow");
        } else {
            self.wake().step(fire);
        }
    }
}
