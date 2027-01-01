//! Godot mesh boundary for the fight lab. The caller runs the usual
//! floats-only surface guard and provides the masks computed by the carver.
use crate::cut::{unit, Bounds, Face, Point, Region};
use crate::planes::Surface;
use godot::prelude::*;

const INDEX: usize = 12;
const SLOTS: usize = INDEX + 1;

fn xyz(v: Vector3) -> Point {
    [v.x, v.y, v.z]
}
fn vector([x, y, z]: Point) -> Vector3 {
    Vector3::new(x, y, z)
}

struct Channel {
    slot: usize,
    offset: usize,
    width: usize,
    data: Variant,
}

fn read(
    arrays: &VarArray,
    format: i64,
    transform: Transform3D,
) -> Result<(Surface, Vec<Channel>), &'static str> {
    if arrays.len() != SLOTS {
        return Err("invalid slot count");
    }
    let vertices = arrays.at(0).to::<PackedVector3Array>();
    let count = vertices.len();
    let mut stride = 0;
    let mut layout = Vec::new();
    for slot in 0..10 {
        let data = arrays.at(slot);
        if data.is_nil() {
            continue;
        }
        let width = match slot {
            0 | 1 => 3,
            2 | 3 => 4,
            4 | 5 => 2,
            // Godot 4.7 Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT = 13, three bits per channel.
            _ => match (format >> (13 + 3 * (slot - 6))) & 7 {
                n @ 4..=7 => n as usize - 3,
                _ => return Err("packed custom channel"),
            },
        };
        layout.push(Channel {
            slot,
            width,
            offset: stride,
            data,
        });
        stride += width;
    }
    let mut rows = vec![0.; count * stride];
    for ch in &layout {
        let mut output = rows
            .chunks_exact_mut(stride)
            .map(|r| &mut r[ch.offset..ch.offset + ch.width]);
        macro_rules! column {
            ($ty:ty, $convert:expr) => {{
                let col = ch.data.to::<$ty>();
                if col.len() != count {
                    return Err("bad vertex count");
                }
                for (dst, &value) in output.by_ref().zip(col.as_slice()) {
                    dst.copy_from_slice(&$convert(value));
                }
            }};
        }
        match ch.slot {
            0 | 1 => column!(PackedVector3Array, xyz),
            3 => column!(PackedColorArray, |v: Color| [v.r, v.g, v.b, v.a]),
            4 | 5 => column!(PackedVector2Array, |v: Vector2| [v.x, v.y]),
            _ => {
                let col = ch.data.to::<PackedFloat32Array>();
                if col.len() != count * ch.width {
                    return Err("bad channel length");
                }
                for (dst, src) in output.zip(col.as_slice().chunks_exact(ch.width)) {
                    dst.copy_from_slice(src);
                }
            }
        }
    }
    let idx = arrays.at(INDEX);
    let indices = if idx.is_nil() {
        (0..count as i32).collect()
    } else {
        idx.to::<PackedInt32Array>().to_vec()
    };
    let points = vertices
        .as_slice()
        .iter()
        .map(|&v| xyz(transform * v))
        .collect();
    Ok((
        Surface {
            points,
            channels: rows,
            stride,
            indices,
        },
        layout,
    ))
}

fn write(mesh: Surface, layout: Vec<Channel>, used: &[usize]) -> VarArray {
    let mut result = VarArray::new();
    if used.is_empty() {
        return result;
    }
    result.resize(SLOTS, &Variant::nil());
    for ch in layout {
        let rows = used.iter().map(|&i| {
            let from = i * mesh.stride + ch.offset;
            &mesh.channels[from..from + ch.width]
        });
        let output = match ch.slot {
            0 | 1 => rows
                .map(|r| {
                    let p = [r[0], r[1], r[2]];
                    vector(if ch.slot == 1 { unit(p) } else { p })
                })
                .collect::<PackedVector3Array>()
                .to_variant(),
            3 => rows
                .map(|r| Color::from_rgba(r[0], r[1], r[2], r[3]))
                .collect::<PackedColorArray>()
                .to_variant(),
            4 | 5 => rows
                .map(|r| Vector2::new(r[0], r[1]))
                .collect::<PackedVector2Array>()
                .to_variant(),
            _ => {
                let mut floats = PackedFloat32Array::new();
                floats.resize(used.len() * ch.width);
                for (dst, src) in floats.as_mut_slice().chunks_exact_mut(ch.width).zip(rows) {
                    dst.copy_from_slice(src);
                }
                floats.to_variant()
            }
        };
        result.set(ch.slot, &output);
    }
    result.set(INDEX, &PackedInt32Array::from(mesh.indices.as_slice()));
    result
}

fn faces(masks: VarDictionary) -> Result<Vec<Face>, &'static str> {
    (0..6)
        .map(|i| {
            let mask = masks.get(i).ok_or("missing face mask")?.to::<VarArray>();
            let pixels = mask.at(4).to::<PackedByteArray>().to_vec();
            let width = mask.at(2).to::<u32>() as usize;
            if width == 0
                || width.checked_mul(mask.at(3).to::<u32>() as usize) != Some(pixels.len())
            {
                return Err("bad face mask dimensions");
            }
            Ok(Face {
                start: [mask.at(0).to(), mask.at(1).to()],
                width,
                pixels,
            })
        })
        .collect()
}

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
    let g = vector(center);
    let n = vector(normal);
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

#[allow(clippy::too_many_arguments)]
pub fn cut(
    arrays: VarArray,
    format: i64,
    xf: Transform3D,
    boxes: Array<Aabb>,
    cell: Vector3,
    size: Vector3,
    masks: VarDictionary,
    mut voxels: Option<Gd<Object>>,
    layer: bool,
) -> Result<VarArray, &'static str> {
    let (mut mesh, layout) = read(&arrays, format, xf)?;
    let region = Region {
        bounds: boxes
            .iter_shared()
            .map(|b| Bounds {
                lo: xyz(b.position),
                hi: xyz(b.position + b.size),
            })
            .collect(),
        half: xyz(size * 0.5),
        cell: xyz(cell),
        faces: faces(masks)?,
        overlay: layer,
    };
    if region.cell.iter().any(|x| !x.is_finite() || *x <= 0.) {
        return Err("invalid cell size");
    }
    mesh.split(&region.planes())?;
    let method = StringName::from("runs");
    let used = region.compact(&mut mesh, |g, n, h, overlay| {
        voxels
            .as_mut()
            .is_none_or(|v| wood(v, &method, g, n, h, overlay))
    });
    Ok(write(mesh, layout, &used))
}
