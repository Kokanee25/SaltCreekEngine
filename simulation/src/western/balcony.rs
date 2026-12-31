//! Small-deflection grillage experiment. Positive deflection is down.
//! x runs across the balcony and z runs from the wall to the front.
use super::flex::Nail;

const NX: usize = 5;
const NZ: usize = 9;
const DX: f64 = 0.60;
const DZ: f64 = 0.25;
pub const WIDTH: f64 = DX * (NX - 1) as f64;
pub const DEPTH: f64 = DZ * (NZ - 1) as f64;
const D: usize = NX * NZ * 3;
const DT: f64 = 1. / 60.;
const G: f64 = 9.81;
const SEAT: f64 = 30e6;
const POST: f64 = 20e6;
const BAND: usize = NX * 3 + 3;
type Row = [f64; D];
fn node(x: usize, z: usize) -> usize {
    3 * (x + NX * z)
}

// Store the lower band of a symmetric positive definite system. Factoring
// one row never couples nodes outside the original bandwidth.
#[derive(Clone)]
struct System {
    a: [[f64; BAND]; D],
    b: Row,
}
impl System {
    fn beam(&mut self, i: usize, j: usize, rotation: usize, h: f64, ei: f64) {
        let ids = [i, i + rotation, j, j + rotation];
        let k = super::flex::beam_stiffness(h);
        for r in 0..4 {
            for c in 0..=r {
                self.a[ids[r]][ids[r] - ids[c]] += k[r][c] * ei / h.powi(3);
            }
        }
    }
    fn solve(mut self) -> Row {
        for i in 0..D {
            let pivot = self.a[i][0];
            assert!(pivot.is_finite() && pivot > 0.);
            for j in i + 1..(i + BAND).min(D) {
                let f = self.a[j][j - i] / pivot;
                if f == 0. {
                    continue;
                }
                for k in i + 1..=j {
                    self.a[j][j - k] -= f * self.a[k][k - i];
                }
                self.b[j] -= f * self.b[i];
            }
        }
        for i in (0..D).rev() {
            for j in i + 1..(i + BAND).min(D) {
                self.b[i] -= self.a[j][j - i] * self.b[j];
            }
            self.b[i] /= self.a[i][0];
        }
        self.b
    }
}

/// Downward point force. Use the same four weights for deck height and
/// transmission of an imposed load, including at the outside boundaries.
#[derive(Clone, Copy)]
pub struct Foot {
    pub x: f64,
    pub z: f64,
    pub newtons: f64,
}
fn weights(x: f64, z: f64) -> [(usize, f64); 4] {
    assert!((0.0..=WIDTH).contains(&x) && (0.0..=DEPTH).contains(&z));
    let ix = ((x / DX) as usize).min(NX - 2);
    let iz = ((z / DZ) as usize).min(NZ - 2);
    let a = x / DX - ix as f64;
    let b = z / DZ - iz as f64;
    [
        (node(ix, iz), (1. - a) * (1. - b)),
        (node(ix + 1, iz), a * (1. - b)),
        (node(ix, iz + 1), (1. - a) * b),
        (node(ix + 1, iz + 1), a * b),
    ]
}

pub struct Balcony {
    u: Row,
    v: Row,
    mass: Row,
    frame: System,
    walls: [[Nail; 3]; NX],
    posts: [bool; 3],
    contact: u8,
    pub wall_n: [f64; NX],
    pub post_n: [f64; 3],
    detached: bool,
}
impl Balcony {
    /// Each wall connection has three rotational fasteners and a seat
    /// that is lost when all three pull free. Inputs scale pull-out strength.
    pub fn new(strength: [f64; NX]) -> Self {
        let mut frame = System {
            a: [[0.; BAND]; D],
            b: [0.; D],
        };
        let mut mass = [0.; D];
        let e = 9e9;
        for x in 0..NX {
            for z in 0..NZ {
                let i = node(x, z);
                // Each joist weighs 10 kg, distributed along its length.
                if z > 0 {
                    let j = node(x, z - 1);
                    frame.beam(j, i, 1, DZ, e * 0.05 * 0.16_f64.powi(3) / 12.);
                    mass[i] += 0.625;
                    mass[j] += 0.625;
                }
                if x > 0 {
                    let j = node(x - 1, z);
                    // Eight transverse boards. Back blocking, front beam
                    // and railing resist cross-bay bending at the edges.
                    let board = if z > 0 {
                        e * DZ * 0.032_f64.powi(3) / 12.
                    } else {
                        0.
                    };
                    let edge = if z == 0 || z == NZ - 1 {
                        e * 0.05 * 0.12_f64.powi(3) / 12.
                    } else {
                        0.
                    };
                    let rail = if z == NZ - 1 {
                        e * 0.05 * 0.075_f64.powi(3) / 12.
                    } else {
                        0.
                    };
                    frame.beam(j, i, 2, DX, board + edge + rail);
                    let kg = if z == 0 {
                        8.
                    } else if z == NZ - 1 {
                        9.6 + 8. + 15.
                    } else {
                        9.6
                    };
                    mass[j] += kg / 8.;
                    mass[i] += kg / 8.;
                }
            }
        }
        for i in (0..D).step_by(3) {
            frame.b[i] = mass[i] * G;
            mass[i + 1] = mass[i] * DZ * DZ / 12.;
            mass[i + 2] = mass[i] * DX * DX / 12.;
        }
        for i in 0..D {
            frame.a[i][0] += mass[i] * (1. / DT + 4.) / DT;
        }
        Self {
            u: [0.; D],
            v: [0.; D],
            mass,
            frame,
            posts: [true; 3],
            contact: 7,
            walls: strength.map(|s| {
                [
                    Nail::new(0.15, 8e6, 1800. * s, 0.001),
                    Nail::new(0.15, 8e6, 4000. * s, 0.002),
                    Nail::new(0.15, 8e6, 5200. * s, 0.003),
                ]
            }),
            wall_n: [0.; NX],
            post_n: [0.; 3],
            detached: false,
        }
    }
    pub fn weight(&self) -> f64 {
        self.mass.iter().step_by(3).sum::<f64>() * G
    }
    pub fn sag(&self, x: f64, z: f64) -> f64 {
        weights(x, z).iter().map(|&(i, w)| self.u[i] * w).sum()
    }
    pub fn lost_nails(&self) -> [usize; NX] {
        std::array::from_fn(|x| self.walls[x].iter().filter(|n| n.out()).count())
    }
    pub fn detached(&self) -> bool {
        self.detached
    }
    pub fn post_present(&self, index: usize) -> bool {
        self.posts[index]
    }
    fn remove_post(&mut self, index: usize) {
        self.posts[index] = false;
        self.contact &= !(1 << index);
        self.post_n[index] = 0.;
    }
    /// Solve all members together at 60 Hz. A missing post cannot exert
    /// force. An intact one can push up but cannot pull a lifting deck down.
    pub fn step(&mut self, loads: &[Foot]) -> bool {
        if self.detached {
            return false;
        }
        let mut system = self.frame.clone();
        for i in 0..D {
            system.b[i] += self.mass[i] * ((1. / DT + 4.) * self.u[i] + self.v[i]) / DT;
        }
        for f in loads {
            assert!(f.newtons.is_finite() && f.newtons >= 0.);
            for (i, w) in weights(f.x, f.z) {
                system.b[i] += w * f.newtons;
            }
        }
        for x in 0..NX {
            let i = node(x, 0);
            if self.walls[x].iter().all(Nail::out) {
                continue;
            }
            system.a[i][0] += SEAT;
            for n in &self.walls[x] {
                let (k, rhs) = n.spring();
                system.a[i + 1][0] += k;
                system.b[i + 1] += rhs;
            }
        }
        let present = self
            .posts
            .iter()
            .enumerate()
            .fold(0u8, |a, (i, &p)| a | ((p as u8) << i));
        // Try the last active set first, then enumerate the other seven.
        let (mask, u) = (0..8)
            .map(|i| self.contact ^ i)
            .filter(|&mask| mask & !present == 0)
            .find_map(|mask| {
                let mut s = system.clone();
                for p in 0..3 {
                    if mask & (1 << p) != 0 {
                        s.a[node(2 * p, NZ - 1)][0] += POST;
                    }
                }
                let u = s.solve();
                for p in 0..3 {
                    if self.posts[p] && (u[node(2 * p, NZ - 1)] > 0.) != (mask & (1 << p) != 0) {
                        return None;
                    }
                }
                Some((mask, u))
            })
            .expect("no consistent compression-only support set");
        self.contact = mask;
        for i in 0..D {
            self.v[i] = (u[i] - self.u[i]) / DT;
        }
        self.u = u;
        for p in 0..3 {
            self.post_n[p] = if mask & (1 << p) != 0 {
                POST * u[node(2 * p, NZ - 1)]
            } else {
                0.
            };
        }
        for x in 0..NX {
            let i = node(x, 0);
            self.wall_n[x] = if self.walls[x].iter().all(Nail::out) {
                0.
            } else {
                SEAT * u[i]
            };
            for nail in &mut self.walls[x] {
                nail.advance(u[i + 1]);
            }
        }
        self.detached = present == 0 && self.walls.iter().flatten().all(Nail::out);
        self.detached
    }
}

/// Synthetic fixture for aiming rays at the posts only. Reuse the existing
/// member importer and shot solver. Only an actual grain split removes a post.
pub fn post_targets() -> super::Building {
    use serde_json::json;
    let mut rows = vec![];
    let mut graph = json!({"holds_up":{},"touches":{},"rests_on":[]});
    let basis = json!([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    for (i, id) in POSTS.iter().enumerate() {
        let size = [0.12, 2.5, 0.10];
        rows.push(json!({
          "id":id,"kind":"post","wood":"framing","axis_index":1,"grounded":true,
          "self_weight_N":15.*G,"size":size,"stack_key":0,
          "transform":{"p":[i as f64*WIDTH/2.,1.25,DEPTH],"basis":basis},
          "colliders":[{"shape":"BoxShape3D","local":{"basis":basis,"p":[0,0,0]},"disabled":false,"size":size}],
          "broken":false,"section_left":1.0,"holes":[],"extra_load_N":0,"extra_points":[]
        }));
        graph["holds_up"][*id] = json!([]);
        graph["touches"][*id] = json!([]);
    }
    let materials = json!({"wood_parameters":{"framing":{"compression":30e6,"stiffness":9e9}},
        "free_buckling_factor":1.,"joint_moment_Nm":100.,"joint_uplift_N":800.,"hole_weakening":1.6});
    super::Building::import(
        &serde_json::to_vec(&rows).unwrap(),
        &serde_json::to_vec(&materials).unwrap(),
        &serde_json::to_vec(&graph).unwrap(),
    )
}
const POSTS: [&str; 3] = ["left-post", "middle-post", "right-post"];

pub struct Rig<'a> {
    pub deck: Balcony,
    posts: super::Instance<'a>,
}
impl<'a> Rig<'a> {
    pub fn new(targets: &'a super::Building, strength: [f64; NX]) -> Self {
        Self {
            deck: Balcony::new(strength),
            posts: targets.spawn(),
        }
    }
    pub fn shoot(&mut self, ray: crate::Ray, work_j_m2: f32) -> Option<usize> {
        let hit = self.posts.impacts().len();
        self.posts.step(Some(ray));
        for _ in 0..35 {
            if !self.posts.in_flight() {
                break;
            }
            self.posts.step(None)
        }
        let i = self.posts.impacts().get(hit)?.member;
        let index = POSTS
            .iter()
            .position(|&key| key == self.posts.building().id(i))?;
        if !self.posts.split_from_hit(hit, work_j_m2) {
            return None;
        }
        self.deck.remove_post(index);
        Some(index)
    }
    pub fn shoot_post(&mut self, post: usize) -> bool {
        assert!(post < POSTS.len());
        use glam::Vec3;
        let origin = Vec3::new(post as f32 * 1.2, 1.25, 3.);
        self.shoot(crate::Ray(origin, Vec3::NEG_Z), 1200.) == Some(post)
    }
}

impl Balcony {
    pub fn warp(&self) -> f64 {
        self.sag(0., DEPTH) - self.sag(WIDTH, DEPTH) - self.sag(0., 0.) + self.sag(WIDTH, 0.)
    }
    pub fn reaction(&self) -> f64 {
        self.post_n.iter().chain(&self.wall_n).sum()
    }
    pub fn rail_drop(&self, x: f64) -> f64 {
        self.sag(x, DEPTH)
    }
}

pub const WALK_END: usize = 720;
/// Start from rest, damage at tick 180, approach from the opposite post,
/// cross 2.4 m in 180 ticks, pause at the corner and unload at tick 720.
pub fn walk(t: usize) -> Foot {
    let fraction = ((t as f64 - 360.) / 180.).clamp(0., 1.);
    Foot {
        x: WIDTH * (1. - fraction),
        z: DEPTH - 0.125,
        newtons: if (300..WALK_END).contains(&t) {
            800.
        } else {
            0.
        },
    }
}
/// Translation and slopes of the mass-weighted plane at release, in the
/// grid coordinates. The native host consumes the release event just once.
pub struct Motion {
    pub displacement: [f64; 3],
    pub rate: [f64; 3],
}
impl Balcony {
    pub fn release_motion(&self) -> Option<Motion> {
        if !self.detached {
            return None;
        }
        let fit = |field: &Row| {
            let mut total = 0.;
            let mut centre = 0.;
            for i in (0..D).step_by(3) {
                total += self.mass[i];
                centre += self.mass[i] * (i / 3 / NX) as f64 * DZ;
            }
            centre /= total;
            let (mut x2, mut z2, mut xw, mut zw, mut mean) = (0., 0., 0., 0., 0.);
            for i in (0..D).step_by(3) {
                let x = (i / 3 % NX) as f64 * DX - WIDTH / 2.;
                let z = (i / 3 / NX) as f64 * DZ - centre;
                let m = self.mass[i];
                x2 += m * x * x;
                z2 += m * z * z;
                xw += m * x * field[i];
                zw += m * z * field[i];
                mean += m * field[i];
            }
            [
                mean / total + (DEPTH / 2. - centre) * zw / z2,
                xw / x2,
                zw / z2,
            ]
        };
        Some(Motion {
            displacement: fit(&self.u),
            rate: fit(&self.v),
        })
    }
}

/// Destructive control, separate from the walking replay. First remove all
/// three posts, then apply five equal loads along the free edge.
pub fn release_control(targets: &super::Building) -> (usize, Balcony) {
    let mut r = Rig::new(targets, [1.; NX]);
    for _ in 0..180 {
        r.deck.step(&[]);
    }
    for p in 0..3 {
        assert!(r.shoot_post(p))
    }
    let loads: [Foot; NX] = std::array::from_fn(|x| Foot {
        x: x as f64 * DX,
        z: DEPTH,
        newtons: 750.,
    });
    let tick = (1..=600)
        .find(|_| r.deck.step(&loads))
        .expect("overload failed to release");
    assert_eq!(r.deck.lost_nails(), [3; NX]);
    assert!(!r.deck.step(&loads));
    (tick, r.deck)
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::Vec3;
    fn check_balance(d: &Balcony, extra: f64) {
        assert!((d.reaction() - d.weight() - extra).abs() < 0.01);
        assert!(d.post_n.iter().all(|f| *f >= 0.));
    }
    #[test]
    fn a_miss_or_bore_cannot_delete_a_post() {
        let b = post_targets();
        let mut r = Rig::new(&b, [1.; 5]);
        let ray = |x| crate::Ray(Vec3::new(x, 1., 3.), Vec3::NEG_Z);
        assert_eq!(r.shoot(ray(0.3), 1200.), None);
        assert_eq!(r.shoot(ray(0.), 1e6), None);
        assert!(r.deck.post_present(0));
        assert_eq!(r.shoot(ray(0.025), 1200.), Some(0));
        assert!(!r.deck.post_present(0));
        assert!(!r.shoot_post(0));
        assert_eq!(r.posts.pieces().len(), 2);
        assert!(r.deck.post_present(1) && r.deck.post_present(2));
    }
    #[test]
    fn mirror_symmetry_and_uplift() {
        let b = post_targets();
        let mut a = Rig::new(&b, [1.; 5]);
        let mut other = Rig::new(&b, [1.; 5]);
        for t in 0..960 {
            if t == 180 {
                assert!(a.shoot_post(0) && other.shoot_post(2));
            }
            let f = walk(t);
            a.deck.step(&[f]);
            other.deck.step(&[Foot {
                x: WIDTH - f.x,
                ..f
            }]);
            let d = &a.deck;
            if [179, 299, 719, 959].contains(&t) {
                // Roll moment about the deck centre line. Uniform self-weight
                // cancels and the rotation springs act about the other axis.
                let mut roll = 0.;
                for (x, n) in d.wall_n.iter().enumerate() {
                    roll += (x as f64 * DX - WIDTH / 2.) * n;
                }
                for (p, n) in d.post_n.iter().enumerate() {
                    roll += (p as f64 * 2. * DX - WIDTH / 2.) * n;
                }
                assert!((roll - (f.x - WIDTH / 2.) * f.newtons).abs() < 0.01);
            }
            assert!((d.warp() + other.deck.warp()).abs() < 1e-8);
            for (u, v) in d.post_n.iter().zip(other.deck.post_n.iter().rev()) {
                assert!((u - v).abs() < 1e-5);
            }
            match t {
                179 | 299 | 959 => check_balance(d, 0.),
                719 => {
                    check_balance(d, 800.);
                    assert!(d.sag(0., DEPTH) > 0.009 && d.sag(0., DEPTH) < 0.011);
                    assert_eq!(d.post_n[0], 0.);
                    assert!(d.post_n[1] > 1200.);
                    assert!(d.post_present(2) && d.sag(WIDTH, DEPTH) < 0.);
                    assert_eq!(d.post_n[2], 0.);
                    assert_eq!(d.lost_nails(), [0; 5]);
                }
                _ => {}
            }
        }
        assert!(a.deck.post_n[2] > 0.);
        assert!(a.deck.rail_drop(0.) < 0.002);
    }
    #[test]
    fn intact_walk_and_partial_release() {
        let b = post_targets();
        let mut intact = Rig::new(&b, [1.; 5]);
        let mut weak = Rig::new(&b, [0.1, 1., 1., 1., 1.]);
        let mut changes = vec![];
        for t in 0..1000 {
            if t == 180 {
                assert!(weak.shoot_post(0));
            }
            intact.deck.step(&[walk(t)]);
            let mut f = walk(t);
            if t >= WALK_END {
                f.newtons = 2400.;
            }
            let last = weak.deck.lost_nails();
            assert!(!weak.deck.step(&[f]));
            if weak.deck.lost_nails() != last {
                changes.push(weak.deck.lost_nails())
            }
            if t == 719 {
                assert_eq!(weak.deck.post_n[0], 0.);
                assert!(weak.deck.post_n[1] > intact.deck.post_n[1] * 3.);
                check_balance(&intact.deck, 800.);
                check_balance(&weak.deck, 800.);
                assert!(intact.deck.sag(0., DEPTH) < 0.0001);
                assert!(weak.deck.sag(0., DEPTH) > 0.017);
                assert_eq!(weak.deck.lost_nails(), [1, 0, 0, 0, 0]);
            }
        }
        assert_eq!(
            changes,
            [
                [1, 0, 0, 0, 0],
                [2, 0, 0, 0, 0],
                [3, 0, 0, 0, 0],
                [3, 1, 0, 0, 0]
            ]
        );
        assert_eq!(weak.deck.wall_n[0], 0.);
        assert!(weak.deck.wall_n[1] > 900.);
        check_balance(&weak.deck, 2400.);
        assert_eq!(intact.deck.lost_nails(), [0; 5]);
    }
    #[test]
    fn weakening_leaves_a_set_under_self_weight() {
        let b = post_targets();
        let mut r = Rig::new(&b, [0.1, 1., 1., 1., 1.]);
        let mut nail_tick = None;
        for t in 0..1000 {
            if t == 180 {
                assert!(r.shoot_post(0))
            }
            r.deck.step(&[walk(t)]);
            if r.deck.lost_nails()[0] > 0 && nail_tick.is_none() {
                nail_tick = Some(t)
            }
        }
        assert_eq!(nail_tick, Some(585));
        assert_eq!(r.deck.lost_nails(), [1, 0, 0, 0, 0]);
        assert!((0.007..0.008).contains(&r.deck.sag(0., DEPTH)));
        check_balance(&r.deck, 0.);
    }

    #[test]
    fn unsupported_deck_releases_once() {
        let (t, d) = release_control(&post_targets());
        let f = d.release_motion().unwrap();
        assert!(t > 60 && f.displacement[0] > 0. && f.rate[0] > 0.);
        assert!(f.displacement[1].abs() < 1e-8);
        println!(
            "release tick {t}, displacement {:?}, rates {:?}",
            f.displacement, f.rate
        );
    }
}
