//! Standalone lab fallback for builds with a separate Western plugin.
use crate::cut::{Point, Region};
use crate::planes::Surface;
use godot::prelude::*;

// Delegate the off-face solid test to the same VoxelMember instance. No
// precomputed occupancy answers or substitutes are passed to the candidate.
fn wood(
    member: &mut Gd<Object>,
    method: &StringName,
    center: Point,
    normal: Point,
    h: f32,
    overlay: bool,
) -> bool {
    let g = Vector3::new(center[0], center[1], center[2]);
    let n = Vector3::new(normal[0], normal[1], normal[2]);
    let mut runs = |origin: Vector3, dir: Vector3| {
        member
            .call(
                method,
                &[origin.to_variant(), dir.to_variant(), (2. * h).to_variant()],
            )
            .to::<PackedFloat32Array>()
    };
    if overlay {
        [n, -n].into_iter().any(|d| {
            let r = runs(g, d);
            r.len() >= 2 && f64::from(r.as_slice()[0]) <= f64::from(h) * 1.9
        })
    } else {
        let depth = f64::from(h) * 1.4;
        runs(g + n * h, -n)
            .as_slice()
            .as_chunks::<2>()
            .0
            .iter()
            .any(|r| f64::from(r[0]) <= depth && depth <= f64::from(r[1]))
    }
}

pub(crate) fn compact(
    mesh: &mut Surface,
    region: &Region,
    mut voxels: Option<Gd<Object>>,
) -> Vec<usize> {
    let method = StringName::from("runs");
    region.compact(mesh, |g, n, h, overlay| {
        voxels
            .as_mut()
            .is_none_or(|v| wood(v, &method, g, n, h, overlay))
    })
}
