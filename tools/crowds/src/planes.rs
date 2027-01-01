//! Split an indexed surface by an ordered batch of axis-aligned planes.
//! Shared by the split-only baseline and the complete surface operation.
// For a given plane there are few crossings per vertex. Index these
// short adjacency lists by the first endpoint, preserving distinct UV seams.
struct Edge {
    end: usize,
    vertex: i32,
    previous: Option<usize>,
}

pub struct Surface {
    pub points: Vec<[f32; 3]>,
    pub channels: Vec<f32>,
    pub indices: Vec<i32>,
    pub stride: usize,
}

impl Surface {
    pub fn split(&mut self, planes: &[f64]) -> Result<(), &'static str> {
        let (slices, extra) = planes.as_chunks::<2>();
        if self.stride == 0
            || self.points.len().checked_mul(self.stride) != Some(self.channels.len())
            || self.indices.len() % 3 != 0
            || self
                .indices
                .iter()
                .any(|&i| i as usize >= self.points.len())
            || !extra.is_empty()
            || slices
                .iter()
                .any(|p| !matches!(p[0], 0.0 | 1.0 | 2.0) || !p[1].is_finite())
        {
            return Err("invalid surface or planes");
        }

        let mut heads = Vec::new();
        let mut edges: Vec<Edge> = Vec::new();
        let mut distance = Vec::new();
        let mut next = Vec::new();
        for plane in slices {
            heads.clear();
            heads.resize(self.points.len(), None::<usize>);
            edges.clear();
            distance.clear();
            let axis = plane[0] as usize;
            distance.extend(self.points.iter().map(|v| {
                let delta = f64::from(v[axis]) - plane[1];
                if delta.abs() < 1e-5 {
                    0.0
                } else {
                    delta as f32
                }
            }));

            let mut crossing = |mut i: usize, mut j: usize| -> Result<i32, &'static str> {
                // Sort by position for reproducible rounding on coincident seams.
                if self.points[i] > self.points[j] {
                    std::mem::swap(&mut i, &mut j);
                }
                let mut link = heads[i];
                while let Some(index) = link {
                    let edge = &edges[index];
                    if edge.end == j {
                        return Ok(edge.vertex);
                    }
                    link = edge.previous;
                }
                let id = i32::try_from(self.points.len()).map_err(|_| "too many vertices")?;
                let previous = heads[i].replace(edges.len());
                edges.push(Edge {
                    end: j,
                    vertex: id,
                    previous,
                });
                let left = f64::from(distance[i]);
                let fraction = left / (left - f64::from(distance[j]));
                // Vector3 uses single precision. Scalar GDScript interpolation
                // uses doubles until the result goes back into the packed row.
                self.points.push(std::array::from_fn(|k| {
                    let start = self.points[i][k];
                    start + (self.points[j][k] - start) * fraction as f32
                }));
                let stride = self.stride;
                let out = self.channels.len();
                self.channels.resize(out + stride, 0.);
                let (src, dst) = self.channels.split_at_mut(out);
                let left = &src[i * stride..][..stride];
                let right = &src[j * stride..][..stride];
                for k in 0..stride {
                    let start = f64::from(left[k]);
                    dst[k] = (start + fraction * (f64::from(right[k]) - start)) as f32;
                }
                Ok(id)
            };
            next.clear();
            let mut uncut_start = 0;
            for (t, tri) in self.indices.as_chunks::<3>().0.iter().enumerate() {
                let side: [f32; 3] = std::array::from_fn(|k| distance[tri[k] as usize]);
                if side.iter().all(|&d| d >= 0.) || side.iter().all(|&d| d <= 0.) {
                    continue;
                }
                // Copy consecutive unaffected triangles as one slice.
                next.extend_from_slice(&self.indices[uncut_start..t * 3]);
                uncut_start = t * 3 + 3;
                // Rotate cyclically so the edge opposite the pivot has a
                // consistent diagonal. Preserve winding and emission order.
                let pivot = side.iter().position(|&d| d == 0.).unwrap_or_else(|| {
                    let positive = side.iter().filter(|&&d| d > 0.).count() == 1;
                    side.iter().position(|&d| (d > 0.) == positive).unwrap()
                });
                let [a, b, c] = std::array::from_fn(|k| tri[(k + pivot) % 3]);
                if side[pivot] == 0. {
                    let mid = crossing(b as usize, c as usize)?;
                    next.extend_from_slice(&[a, b, mid, a, mid, c]);
                } else {
                    let first = crossing(a as usize, b as usize)?;
                    let second = crossing(a as usize, c as usize)?;
                    next.extend_from_slice(&[a, first, second, first, b, c, first, c, second]);
                }
            }
            if uncut_start > 0 {
                next.extend_from_slice(&self.indices[uncut_start..]);
                std::mem::swap(&mut next, &mut self.indices);
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn square() -> Surface {
        Surface {
            points: vec![[-1., -1., 0.], [1., -1., 0.], [1., 1., 0.], [-1., 1., 0.]],
            channels: vec![0., 1., 2., 1., 2., 3., 0., 3.],
            indices: vec![0, 1, 2, 2, 3, 0],
            stride: 2,
        }
    }

    #[test]
    fn shared_diagonal_is_cut_once() {
        let mut mesh = square();
        mesh.split(&[0., 0.]).unwrap();
        assert_eq!(mesh.points.len(), 7);
        assert_eq!(
            mesh.indices,
            [0, 4, 5, 4, 1, 2, 4, 2, 5, 2, 6, 5, 6, 3, 0, 6, 0, 5]
        );
        assert_eq!(mesh.points[5], [0., 0., 0.]);
        assert_eq!(&mesh.channels[10..12], &[1., 2.]);
    }

    #[test]
    fn aligned_vertex_and_repeated_plane() {
        let mut mesh = square();
        mesh.indices.truncate(3);
        mesh.points[1][0] = 0.000001;
        mesh.split(&[0., 0., 0., 0., 2., 0.]).unwrap();
        assert_eq!(mesh.indices, [1, 2, 4, 1, 4, 0]);
        assert_eq!(mesh.points[4], [0.; 3]);
        assert_eq!(mesh.channels.len(), 10);
    }

    #[test]
    fn multi_axis_preserves_winding_and_area() {
        let mut mesh = square();
        mesh.split(&[0., 0.25, 1., -0.5]).unwrap();
        let mut area = 0.;
        for tri in mesh.indices.chunks_exact(3) {
            let [p, q, r] = std::array::from_fn(|i| mesh.points[tri[i] as usize]);
            let cross = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
            assert!(cross > 0.);
            area += cross * 0.5;
        }
        assert!((area - 4.).abs() < 1e-5);
    }

    #[test]
    fn malformed_input_is_rejected() {
        assert!(square().split(&[1.]).is_err());
        assert!(square().split(&[3., 0.]).is_err());
        let mut mesh = square();
        mesh.indices[0] = -1;
        assert!(mesh.split(&[0., 0.]).is_err());
        let mut mesh = square();
        mesh.channels.pop();
        assert!(mesh.split(&[]).is_err());
    }
}
