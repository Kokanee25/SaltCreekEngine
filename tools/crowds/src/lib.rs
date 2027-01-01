//! Godot adapter for a single observer. The host owns nodes and emits signals.
use godot::prelude::*;
mod memory;

struct CrowdLab;
#[gdextension]
unsafe impl ExtensionLibrary for CrowdLab {}

#[derive(GodotClass)]
#[class(base=RefCounted, init)]
struct SightBatch {
    memory: memory::Memory,
    positions: Vec<[f32; 3]>,
}

#[godot_api]
impl SightBatch {
    #[func]
    fn forget(&mut self, id: i64) {
        self.memory.forget(id);
    }

    #[func]
    fn minded(&self, ids: PackedInt64Array, candidates: PackedInt32Array) -> PackedByteArray {
        let mut flags = PackedByteArray::new();
        for &slot in candidates.as_slice() {
            let Some(&id) = ids.as_slice().get(slot as usize) else {
                godot_error!("Invalid person index");
                return PackedByteArray::new();
            };
            flags.push(self.memory.minded(id) as u8);
        }
        flags
    }

    #[func]
    #[allow(clippy::too_many_arguments)]
    fn observe(
        &mut self,
        dt: f64,
        elapsed: f64,
        clock: f64,
        calm_every: i64,
        ids: PackedInt64Array,
        positions: PackedVector3Array,
        candidates: PackedInt32Array,
        kept: PackedInt32Array,
        visibility: PackedFloat64Array,
    ) -> PackedInt32Array {
        self.positions.clear();
        self.positions
            .extend(positions.as_slice().iter().map(|v| [v.x, v.y, v.z]));
        match self.memory.update(memory::Look {
            dt,
            elapsed,
            clock,
            calm_every,
            ids: ids.as_slice(),
            positions: &self.positions,
            candidates: candidates.as_slice(),
            kept: kept.as_slice(),
            visibility: visibility.as_slice(),
        }) {
            Ok(events) => PackedInt32Array::from(events.as_slice()),
            Err(message) => {
                godot_error!("Rejected sight batch: {message}");
                PackedInt32Array::new()
            }
        }
    }

    /// Readback only for parity checks. No per-pair calls in the timed loop.
    #[func]
    fn inspect_pair(&self, id: i64) -> PackedFloat64Array {
        let Some(r) = self.memory.get(id) else {
            return PackedFloat64Array::new();
        };
        PackedFloat64Array::from(
            &[
                r.awareness,
                r.seen as u8 as f64,
                r.counted,
                r.position[0] as f64,
                r.position[1] as f64,
                r.position[2] as f64,
                r.time,
                self.memory.minded(id) as u8 as f64,
            ][..],
        )
    }
}

mod planes;

#[derive(GodotClass)]
#[class(base=RefCounted, init)]
struct FightPlanes;

#[godot_api]
impl FightPlanes {
    #[func]
    fn split(
        &self,
        indices: PackedInt32Array,
        positions: PackedVector3Array,
        channels: PackedFloat32Array,
        stride: i64,
        planes: PackedFloat64Array,
    ) -> VarArray {
        let mut mesh = planes::Surface {
            indices: indices.as_slice().to_vec(),
            points: positions
                .as_slice()
                .iter()
                .map(|v| [v.x, v.y, v.z])
                .collect(),
            channels: channels.as_slice().to_vec(),
            stride: stride as usize,
        };
        if let Err(reason) = mesh.split(planes.as_slice()) {
            godot_error!("Rejected plane batch: {reason}");
            return VarArray::new();
        }
        let vertices: PackedVector3Array = mesh
            .points
            .into_iter()
            .map(|[x, y, z]| Vector3::new(x, y, z))
            .collect();
        varray![
            &PackedInt32Array::from(mesh.indices.as_slice()),
            &vertices,
            &PackedFloat32Array::from(mesh.channels.as_slice())
        ]
    }
}
