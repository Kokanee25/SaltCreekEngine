use crate::hearing::{self, Response, Starts, Stimulus};
use godot::prelude::*;

#[derive(GodotClass)]
#[class(base=RefCounted, init)]
struct EarBatch {
    starts: Starts,
}

fn xyz(v: Vector3) -> hearing::Point {
    [v.x, v.y, v.z]
}

#[godot_api]
impl EarBatch {
    #[func]
    fn listen(
        &self,
        at: Vector3,
        reach: f64,
        fuse: bool,
        eyes: PackedVector3Array,
        ears: PackedInt32Array,
        hits: PackedVector3Array,
    ) -> PackedFloat64Array {
        if ears.len() != eyes.len() || hits.len() != eyes.len() {
            godot_error!("Hearing input length mismatch");
            return PackedFloat64Array::new();
        }
        let mut out = PackedFloat64Array::new();
        out.resize(eyes.len());
        for (i, value) in out.as_mut_slice().iter_mut().enumerate() {
            *value = hearing::listen(
                xyz(at),
                reach,
                fuse,
                xyz(eyes.as_slice()[i]),
                ears.as_slice()[i],
                xyz(hits.as_slice()[i]),
            );
        }
        out
    }

    #[func]
    fn reset_claims(&mut self, occupied: PackedInt64Array) {
        self.starts.reset(occupied.as_slice());
    }

    #[func]
    #[allow(clippy::too_many_arguments)]
    fn sense(
        &mut self,
        tick: i64,
        hz: i64,
        at: Vector3,
        body: Vector3,
        stage: i32,
        old_fear: f64,
        revealed: bool,
        nerve: f64,
        shaken: bool,
        strength: f64,
        reach: f64,
    ) -> PackedFloat64Array {
        let input = Stimulus {
            tick,
            hz,
            at: xyz(at),
            body: xyz(body),
            stage,
            old_fear,
            revealed,
            nerve,
            shaken,
            strength,
            reach,
        };
        let (action, d, f) = input.apply(&mut self.starts);
        let code = match action {
            Response::Start(frame) => frame as f64,
            Response::Hold => 0.,
            Response::Replace => -1.,
            Response::Reconsider => -2.,
        };
        PackedFloat64Array::from(&[code, d, f][..])
    }

    #[func]
    fn start(&self, tick: i64, due: i64, elapsed: f64, unseen: bool, fear: f64, nerve: f64) -> i32 {
        hearing::start(tick, due, elapsed, unseen, fear, nerve)
    }

    #[func]
    fn plausible(&self, at: Vector3, last: Vector3, age: f64) -> bool {
        hearing::plausible(xyz(at), xyz(last), age)
    }

    /// Anonymous noises. A positive code means update the hunted target.
    #[func]
    fn alert(&self, kind: StringName, calm: bool, target_possible: bool, ally_near: bool) -> i32 {
        hearing::alert(&kind.to_string(), calm, target_possible, ally_near)
    }
}
