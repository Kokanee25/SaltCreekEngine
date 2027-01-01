//! Per-observer visual memory. Inputs are in LookCore's retained row order.
//! Time spent looking and game time advance independently in Western.
use std::collections::HashMap;

#[derive(Debug, PartialEq)]
pub struct Record {
    pub awareness: f64,
    pub seen: bool,
    pub counted: f64,
    pub position: [f32; 3],
    pub time: f64,
}

#[derive(Default)]
pub struct Memory(HashMap<i64, Record>);

pub struct Look<'a> {
    pub dt: f64,
    pub elapsed: f64,
    pub clock: f64,
    pub calm_every: i64,
    pub ids: &'a [i64],
    pub positions: &'a [[f32; 3]],
    pub candidates: &'a [i32],
    pub kept: &'a [i32],
    pub visibility: &'a [f64],
}

impl Memory {
    pub fn get(&self, id: i64) -> Option<&Record> {
        self.0.get(&id)
    }

    pub fn forget(&mut self, id: i64) {
        self.0.remove(&id);
    }

    pub fn minded(&self, id: i64) -> bool {
        self.get(id).is_some_and(|r| r.awareness > 0.0)
    }

    /// One update per target. A positive event means spotted, negative lost.
    /// Offset grid indices by one to preserve the sign for slot zero.
    pub fn update(&mut self, look: Look<'_>) -> Result<Vec<i32>, &'static str> {
        if look.ids.len() != look.positions.len()
            || look.kept.len() != look.visibility.len()
            || look.calm_every < 1
            || !look.dt.is_finite()
            || look.dt < 0.0
            || !look.elapsed.is_finite()
            || !look.clock.is_finite()
        {
            return Err("invalid look dimensions or clock");
        }
        // Validate the whole batch before committing any observer state.
        let mut previous = -1;
        for (&row, &v) in look.kept.iter().zip(look.visibility) {
            let &slot = look.candidates.get(row as usize).ok_or("bad candidate")?;
            if row <= previous
                || slot as usize >= look.ids.len()
                || slot == i32::MAX
                || !(0.0..=1.5).contains(&v)
                || self
                    .get(look.ids[slot as usize])
                    .is_some_and(|r| r.counted > look.elapsed)
            {
                return Err("invalid retained row");
            }
            previous = row;
        }

        let mut events = Vec::new();
        for (&row, &v) in look.kept.iter().zip(look.visibility) {
            let slot = look.candidates[row as usize];
            let entry = self
                .0
                .entry(look.ids[slot as usize])
                .or_insert_with(|| Record {
                    awareness: 0.0,
                    seen: false,
                    counted: look.elapsed - look.dt,
                    position: [f32::INFINITY; 3],
                    time: f64::NEG_INFINITY,
                });
            let mut delta = look.elapsed - entry.counted;
            if entry.awareness == 0.0 {
                delta = delta.min(look.dt * look.calm_every as f64);
            }
            entry.counted = look.elapsed;
            entry.awareness = if v > 0.0 {
                (entry.awareness + v * 3.0 * delta).min(1.0)
            } else {
                (entry.awareness - delta * 0.05).max(0.0)
            };
            let visible = v > 0.0 && entry.awareness >= 1.0;
            if visible {
                entry.position = look.positions[slot as usize];
                entry.time = look.clock;
            }
            if visible != entry.seen {
                events.push(if visible { slot + 1 } else { -(slot + 1) });
                entry.seen = visible;
            }
        }
        Ok(events)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn look<'a>(elapsed: f64, ids: &'a [i64], visibility: &'a [f64]) -> Look<'a> {
        Look {
            dt: 0.25,
            elapsed,
            clock: elapsed + 4.0,
            calm_every: 2,
            ids,
            positions: &[[1.0; 3], [2.0; 3]],
            candidates: &[1, 0],
            kept: &[0, 1],
            visibility,
        }
    }

    #[test]
    fn order_identity_loss_and_removal() {
        let mut m = Memory::default();
        assert_eq!(m.update(look(1., &[8, 9], &[1.5, 1.5])).unwrap(), [2, 1]);
        assert!(m.update(look(2., &[8, 9], &[1., 1.])).unwrap().is_empty());
        assert_eq!(m.update(look(3., &[9, 8], &[0., 0.])).unwrap(), [-2, -1]);
        assert_eq!(m.get(9).unwrap().position, [2.; 3]);
        assert_eq!(m.get(9).unwrap().time, 6.);
        assert!(m.minded(9));
        m.forget(9);
        assert!(!m.minded(9));
        assert!(m.get(8).is_some());
    }

    #[test]
    fn skipped_time_is_capped_only_for_unminded_targets() {
        let mut m = Memory::default();
        m.update(look(1., &[8, 9], &[0., 0.5])).unwrap();
        m.update(look(5., &[8, 9], &[0.5, 0.])).unwrap();
        assert_eq!(m.get(9).unwrap().awareness, 0.75);
        assert_eq!(m.get(8).unwrap().awareness, 0.375 - 0.2);
        m.update(look(25., &[8, 9], &[0., 0.])).unwrap();
        assert!(!m.minded(8) && !m.minded(9));
    }

    #[test]
    fn invalid_second_row_leaves_first_untouched() {
        let mut m = Memory::default();
        assert!(m.update(look(1., &[8, 9], &[1., f64::NAN])).is_err());
        assert!(m.get(9).is_none());
        let mut bad = look(1., &[8, 9], &[1., 1.]);
        bad.kept = &[0, 2];
        assert!(m.update(bad).is_err());
        assert!(m.get(9).is_none());
    }
}
