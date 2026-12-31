//! Salt Creek storage trial. One vector per building, addressed by stable local id.
//! No renderer or physics dependencies. These rows are only the structural inventory.
use std::mem::size_of;

// Preserve the original API for desktop tools. Portable hosts can depend
// directly on saltcreek-sim without building this package.
pub use saltcreek_sim as replay;

pub const MEMBERS: usize = 15_697;

#[repr(C)]
#[derive(Clone, Copy)]
struct Member {
    center_mm: [i32; 3],
    size_mm: [u16; 3],
    health: u16,
    material: u16,
    flags: u16,
}

pub struct Building {
    rows: Box<[Member]>,
}

impl Building {
    pub fn fixture() -> Self {
        let mut rows = Vec::with_capacity(MEMBERS);
        for id in 0..MEMBERS as i32 {
            rows.push(Member {
                center_mm: [id % 64 * 150, id / 64 % 24 * 100, id / (64 * 24) * 3000],
                size_mm: [150, 100, 35],
                health: 100,
                material: 1,
                flags: 0,
            });
        }
        Self {
            rows: rows.into_boxed_slice(),
        }
    }

    pub fn damage(&mut self, id: usize, points: u16) -> Option<u16> {
        let row = self.rows.get_mut(id)?;
        row.health = row.health.saturating_sub(points);
        Some(row.health)
    }

    pub fn damaged(&self) -> usize {
        self.rows.iter().filter(|r| r.health < 100).count()
    }

    pub fn bytes(&self) -> usize {
        self.rows.len() * size_of::<Member>()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storage_budget() {
        let b = Building::fixture();
        assert_eq!(b.rows.len(), MEMBERS);
        assert!(b.bytes() <= MEMBERS * 32);
        assert_eq!(b.damaged(), 0);
    }

    #[test]
    fn damage_is_local_and_saturates() {
        let mut first = Building::fixture();
        let second = Building::fixture();
        assert_eq!(first.damage(0, 30), Some(70));
        assert_eq!(first.damage(0, 90), Some(0));
        assert_eq!(first.damage(MEMBERS - 1, 1), Some(99));
        assert_eq!(first.damage(MEMBERS, 100), None);
        assert_eq!(first.damaged(), 2);
        assert_eq!(second.damaged(), 0);
    }
}
