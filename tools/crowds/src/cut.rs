//! Cut surfaces in member coordinates and keep the original mesh channels.
use crate::planes::Surface;
pub type Point = [f32; 3];

pub struct Bounds {
    pub lo: Point,
    pub hi: Point,
}

pub struct Face {
    pub start: [i64; 2],
    pub width: usize,
    pub pixels: Vec<u8>,
}

pub struct Region {
    pub bounds: Vec<Bounds>,
    pub half: Point,
    pub cell: Point,
    pub faces: Vec<Face>,
    pub overlay: bool,
}

/// Preserve the engine's component-wise single precision division (including
/// subunit normals). Multiplying by a reciprocal changes some low bits.
pub fn unit(v: Point) -> Point {
    let length = squared(v).sqrt();
    if length == 0.0 {
        [0.; 3]
    } else {
        v.map(|x| x / length)
    }
}

fn squared([x, y, z]: Point) -> f32 {
    x * x + y * y + z * z
}

fn cross(a: Point, b: Point, c: Point) -> Point {
    let [x, y, z] = std::array::from_fn(|k| b[k] - a[k]);
    let [u, v, w] = std::array::from_fn(|k| c[k] - a[k]);
    [y * w - z * v, z * u - x * w, x * v - y * u]
}

impl Region {
    // Compute the union of touched grid planes, preserving axis and distance order.
    pub fn planes(&self) -> Vec<f64> {
        let mut planes = Vec::new();
        for axis in 0..3 {
            let h = f64::from(self.half[axis]);
            let step = f64::from(self.cell[axis]);
            let mut slices = Vec::new();
            for b in &self.bounds {
                let index = |x: f32| (f64::from(x) + h) / step;
                let first = (index(b.lo[axis]) - 1e-4).ceil() as i64;
                let last = (index(b.hi[axis]) + 1e-4).floor() as i64;
                slices.extend(first..=last);
            }
            slices.sort_unstable();
            slices.dedup();
            for k in slices {
                let pos = k as f64 * step - h;
                if pos > -h + 1e-4 && pos < h - 1e-4 {
                    planes.extend([axis as f64, pos]);
                }
            }
        }
        planes
    }

    // Only triangles in a damaged box require a normal or a voxel query.
    // Godot AABB.has_point includes the upper bound.
    fn keep(
        &self,
        tri: [Point; 3],
        probe: &mut impl FnMut(Point, Point, f32, bool) -> bool,
    ) -> bool {
        let [a, b, c] = tri;
        let center: Point = std::array::from_fn(|i| (a[i] + b[i] + c[i]) / 3.);
        if !self
            .bounds
            .iter()
            .any(|bounds| (0..3).all(|i| (bounds.lo[i]..=bounds.hi[i]).contains(&center[i])))
        {
            return true;
        }
        let h = self.cell[0].min(self.cell[1]).min(self.cell[2]);
        if !self.overlay
            && (0..3)
                .any(|i| f64::from(center[i].abs()) > f64::from(self.half[i]) + 0.5 * f64::from(h))
        {
            return true;
        }
        let normal = cross(a, b, c);
        if f64::from(squared(normal)) < 1e-20 {
            return false;
        }
        let n = unit(normal);
        if self.overlay {
            return probe(center, n, h, true);
        }

        let mut axis = 0;
        for i in 1..3 {
            if n[i].abs() > n[axis].abs() {
                axis = i;
            }
        }
        let side = n[axis].signum();
        let depth = f64::from(center[axis]) - f64::from(side * self.half[axis]);
        if f64::from(n[axis].abs()) <= 0.95 || depth.abs() >= 0.25 * f64::from(self.cell[axis]) {
            return probe(center, n, h, false);
        }

        let face = &self.faces[axis * 2 + usize::from(side > 0.)];
        let [x, y]: [i64; 2] = std::array::from_fn(|k| {
            let i = (axis + 1 + k) % 3;
            let coord = f64::from(center[i]) + f64::from(self.half[i]);
            (coord / f64::from(self.cell[i])).floor() as i64 - face.start[k]
        });
        let bytes = face.pixels.as_slice();
        x < 0
            || y < 0
            || x as usize >= face.width
            || y as usize >= bytes.len() / face.width
            || bytes[y as usize * face.width + x as usize] != 0
    }

    /// Remap in first-use order. Keep the old vertex rows until packing the
    /// output so there is no second copy of the whole interleaved buffer.
    pub fn compact(
        &self,
        mesh: &mut Surface,
        mut probe: impl FnMut(Point, Point, f32, bool) -> bool,
    ) -> Vec<usize> {
        let mut used = Vec::with_capacity(mesh.points.len());
        let mut map = vec![-1; mesh.points.len()];
        let mut write = 0;
        for start in (0..mesh.indices.len()).step_by(3) {
            let corners: [usize; 3] = std::array::from_fn(|i| mesh.indices[start + i] as usize);
            if self.keep(corners.map(|i| mesh.points[i]), &mut probe) {
                for i in corners {
                    if map[i] < 0 {
                        map[i] = used.len() as i32;
                        used.push(i);
                    }
                    mesh.indices[write] = map[i];
                    write += 1;
                }
            }
        }
        mesh.indices.truncate(write);
        used
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn region() -> Region {
        Region {
            bounds: vec![Bounds {
                lo: [-1.; 3],
                hi: [1.; 3],
            }],
            cell: [1.; 3],
            half: [1.; 3],
            faces: (0..6)
                .map(|_| Face {
                    start: [0, 0],
                    width: 2,
                    pixels: vec![1; 4],
                })
                .collect(),
            overlay: false,
        }
    }

    fn triangle() -> [Point; 3] {
        [[0., 0., 1.], [1., 0., 1.], [0., 1., 1.]]
    }

    #[test]
    fn planes_ordered_once_and_outer_boundary_skipped() {
        let mut r = region();
        r.bounds.push(Bounds {
            lo: [-0.5; 3],
            hi: [1.0; 3],
        });
        r.cell[0] = 0.5;
        assert_eq!(r.planes(), [0., -0.5, 0., 0., 0., 0.5, 1., 0., 2., 0.]);
    }

    #[test]
    fn boundary_mask_respects_orientation_and_offsets() {
        let mut r = region();
        let mut no_ray = |_, _, _, _| panic!("no voxel test on box face");
        r.faces[5].pixels[3] = 0;
        let mut points = triangle();
        assert!(!r.keep(points, &mut no_ray));
        r.faces[5].start[0] = 2;
        assert!(r.keep(points, &mut no_ray));
        for p in &mut points {
            p[2] = -1.;
        }
        points.swap(1, 2);
        r.faces[4].pixels[3] = 0;
        assert!(!r.keep(points, &mut no_ray));
    }

    #[test]
    fn overlay_uses_voxels_and_slivers_are_removed_only_near_cut() {
        let mut r = region();
        r.overlay = true;
        assert!(!r.keep(triangle(), &mut |_, dir, h, layer| {
            assert_eq!(dir, [0., 0., 1.]);
            assert!(layer);
            assert_eq!(h, 1.);
            false
        }));
        assert!(!r.keep([[0.; 3]; 3], &mut |_, _, _, _| unreachable!()));
        assert!(r.keep([[2.; 3]; 3], &mut |_, _, _, _| unreachable!()));
        assert_eq!(unit([0.; 3]), [0.; 3]);
    }

    #[test]
    fn surviving_triangles_reuse_indices_in_first_use_order() {
        let mut mesh = Surface {
            points: triangle().to_vec(),
            channels: vec![0., 1., 2.],
            stride: 1,
            indices: vec![0, 0, 0, 2, 0, 1, 1, 2, 0],
        };
        let used = region().compact(&mut mesh, |_, _, _, _| unreachable!());
        assert_eq!(used, [2, 0, 1]);
        assert_eq!(mesh.indices, [0, 1, 2, 2, 0, 1]);
    }
}
