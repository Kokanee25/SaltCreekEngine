use bytemuck::{Pod, Zeroable};
use glam::{vec3, Mat3, Quat, Vec3, Vec4};
use serde_json::Value;

// The first three rows describe an oriented solid. The material is a linear
// reflectance and a surface model index. The upload has no pointer fields.
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub(super) struct Item {
    pub center: Vec4,
    pub half: Vec4,
    pub inverse: Vec4,
    pub paint: Vec4,
}
#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
pub(super) struct Node {
    pub(super) low: [f32; 3],
    pub skip: u32,
    pub(super) high: [f32; 3],
    pub leaf: u32,
}
#[derive(Default)]
pub(super) struct Scene {
    pub items: Vec<Item>,
    pub triangles: Vec<super::mesh::Triangle>,
    pub lights: Vec<Vec4>,
}
pub(super) type Paint = [f32; 4];
pub(super) const OAK: Paint = [0.34, 0.147, 0.060, 1.];
pub(super) const DARK: Paint = [0.128, 0.046, 0.021, 1.];
pub(super) const PINE: Paint = [0.50, 0.315, 0.19, 1.];
pub(super) const FLOOR: Paint = [0.39, 0.225, 0.126, 10.];
pub(super) const IRON: Paint = [0.055, 0.063, 0.075, 2.];
pub(super) const BRASS: Paint = [0.72, 0.387, 0.097, 2.];
pub(super) const CREAM: Paint = [0.76, 0.575, 0.36, 9.];
pub(super) const RED: Paint = [0.32, 0.048, 0.031, 9.];
pub(super) const FELT: Paint = [0.038, 0.135, 0.083, 12.];
pub(super) const GLOW: Paint = [1., 0.54, 0.135, 3.];
pub(super) const PANE: Paint = [0.17, 0.245, 0.26, 4.];
pub(super) fn num(v: &Value) -> f32 {
    v.as_f64().expect("number in saloon_b format 1") as f32
}
pub(super) fn list(v: &Value) -> &[Value] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
pub(super) fn point(v: &Value, y: f32) -> Vec3 {
    vec3(num(&v[0]), y, num(&v[1]))
}
pub(super) fn xyz(v: &Value) -> Vec3 {
    vec3(num(&v[0]), num(&v[1]), num(&v[2]))
}
impl Scene {
    pub fn import(s: &Value) -> Result<Self, &'static str> {
        Self::import_mode(s, false)
    }
    pub(super) fn import_mode(s: &Value, live: bool) -> Result<Self, &'static str> {
        if s["format"] != 1
            || s["id"] != "saloon_b"
            || s["front"]["sign"] != "THE NEW OCCIDENTAL"
            || list(&s["walls"]).len() != 16
            || list(&s["floors"]).len() != 7
            || list(&s["furniture"]).len() != 6
        {
            return Err("Expected the pinned New Occidental format 1 specification");
        }
        let mut sc = Self::default();
        sc.structure(s, live);
        sc.furnish(s);
        Ok(sc)
    }
    pub fn add(&mut self, p: Vec3, size: Vec3, q: Quat, kind: f32, c: Paint) {
        assert!(
            size.min_element() > 0.0 && p.is_finite() && q.is_normalized(),
            "Bad solid {p} {size}"
        );
        self.items.push(Item {
            center: p.extend(kind),
            half: (size * 0.5).extend(self.items.len() as f32),
            inverse: Vec4::from_array(q.conjugate().to_array()),
            paint: Vec4::from_array(c),
        });
    }
    pub fn block(&mut self, p: Vec3, size: Vec3, c: Paint) {
        self.add(p, size, Quat::IDENTITY, 0., c)
    }
    pub fn tube(&mut self, p: Vec3, r: f32, h: f32, c: Paint) {
        self.add(p, vec3(2. * r, h, 2. * r), Quat::IDENTITY, 1., c)
    }
    pub fn oval(&mut self, p: Vec3, size: Vec3, c: Paint) {
        self.add(p, size, Quat::IDENTITY, 2., c)
    }
    pub fn line(&mut self, a: Vec3, b: Vec3, w: f32, d: f32, c: Paint, round: bool) {
        self.add(
            (a + b) * 0.5,
            vec3(w, a.distance(b), d),
            Quat::from_rotation_arc(Vec3::Y, (b - a).normalize()),
            if round { 1. } else { 0. },
            c,
        );
    }
    pub fn beam(&mut self, a: Vec3, b: Vec3, w: f32, c: Paint) {
        self.line(a, b, w, w, c, false)
    }
    pub fn rail(&mut self, a: Vec3, b: Vec3, h: f32) {
        let y = Vec3::Y;
        self.beam(a + y * h, b + y * h, 0.077, OAK);
        self.beam(a + y * (h - 0.065), b + y * (h - 0.065), 0.055, DARK);
        self.beam(a + y * 0.08, b + y * 0.08, 0.07, DARK);
        let n = (a.distance(b) / 0.146).ceil() as i32;
        for i in 0..=n {
            let p = a.lerp(b, i as f32 / n as f32);
            if i % 10 == 0 || i == n {
                self.block(p + y * h * 0.5, vec3(0.105, h + 0.04, 0.105), DARK);
                self.block(p + y * (h + 0.048), vec3(0.15, 0.05, 0.15), OAK);
            } else {
                self.tube(p + y * h * 0.5, 0.022, h - 0.12, OAK);
                self.oval(p + y * h * 0.34, vec3(0.064, 0.22, 0.064), OAK);
            }
        }
    }
    pub fn build(&mut self) -> Vec<Node> {
        fn split(items: &mut [Item], id: usize, nodes: &mut Vec<Node>) {
            let mut lo = Vec3::splat(f32::INFINITY);
            let mut hi = -lo;
            let mut cmin = lo;
            let mut cmax = hi;
            for i in items.iter() {
                let p = i.center.truncate();
                let m = Mat3::from_quat(Quat::from_array(i.inverse.to_array()).conjugate());
                let h = m.x_axis.abs() * i.half.x
                    + m.y_axis.abs() * i.half.y
                    + m.z_axis.abs() * i.half.z;
                lo = lo.min(p - h);
                hi = hi.max(p + h);
                cmin = cmin.min(p);
                cmax = cmax.max(p);
            }
            let here = nodes.len();
            nodes.push(Node {
                low: (lo - Vec3::splat(0.0001)).to_array(),
                high: (hi + Vec3::splat(0.0001)).to_array(),
                skip: 0,
                leaf: 0,
            });
            if items.len() == 1 {
                nodes[here].leaf = id as u32 + 1
            } else {
                let span = cmax - cmin;
                let k = if span.x >= span.y.max(span.z) {
                    0
                } else if span.y > span.z {
                    1
                } else {
                    2
                };
                let mid = items.len() / 2;
                items.select_nth_unstable_by(mid, |a, b| {
                    a.center[k]
                        .total_cmp(&b.center[k])
                        .then(a.half.w.total_cmp(&b.half.w))
                });
                let (l, r) = items.split_at_mut(mid);
                split(l, id, nodes);
                split(r, id + mid, nodes);
            }
            nodes[here].skip = nodes.len() as u32;
        }
        let mut nodes = Vec::with_capacity(self.items.len() * 2);
        split(&mut self.items, 0, &mut nodes);
        nodes
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounds_and_links() {
        let mut sc = Scene::default();
        sc.beam(Vec3::ZERO, vec3(1., 2., 3.), 0.1, DARK);
        sc.tube(vec3(-2., 0., 0.), 0.2, 1., IRON);
        let n = sc.build();
        assert_eq!(n.len(), 3);
        assert_eq!(n[0].skip, 3);
        assert_eq!(n[1].leaf, 1);
        assert_eq!(n[2].leaf, 2);
        assert!(n[0].low[0] < -2.19 && n[0].high[2] > 3.);
        assert_eq!(std::mem::size_of::<Item>(), 64);
        assert_eq!(std::mem::size_of::<Node>(), 32);
    }
    #[test]
    fn rejects_foreign_inputs() {
        assert!(Scene::import(&serde_json::json!({"id":"hotel"})).is_err());
    }
}
