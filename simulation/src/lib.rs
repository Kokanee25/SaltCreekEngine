//! Headless scaling test of the existing browser prototype's exported graph.
//! See `western` for the independent member-level import and replay. Both omit
//! rotating debris, furnishing and contact between bodies.
//! The host supplies bytes, world-space rays and fixed ticks. File access,
//! clocks, graphics and hardware input stay with the host.
#![forbid(unsafe_code)]

pub mod western;

use glam::Vec3;
use serde_json::Value;
use std::{collections::HashSet, mem::size_of};

pub const TICKS_PER_SECOND: u32 = 60;
const STEP: f32 = 1.0 / TICKS_PER_SECOND as f32;
type Index = u16;
#[derive(Clone, Copy)]
pub struct Ray(pub Vec3, pub Vec3);

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub struct PieceKey {
    // A reorder-safe key for the current static export. Editing the geometry
    // needs an authored ID instead. Keys are local to one building.
    pub millimetres: [i32; 6],
    pub material: u16,
}

#[derive(Clone)]
struct Board {
    center: Vec3,
    half: Vec3,
    source: u32,
    group: Index,
    material: u16,
    hole: Option<Vec3>,
    removed: bool,
}

impl Board {
    fn key(&self) -> PieceKey {
        let mut mm = [0; 6];
        for i in 0..3 {
            mm[i] = (self.center[i] * 1000.).round() as i32;
            mm[i + 3] = (self.half[i] * 2000.).round() as i32;
        }
        PieceKey {
            millimetres: mm,
            material: self.material,
        }
    }

    fn intersect(&self, Ray(origin, dir): Ray) -> Option<f32> {
        let p = origin - self.center;
        let (mut near, mut far) = (0.004_f32, 65_f32);
        for i in 0..3 {
            if dir[i].abs() < 1e-7 {
                if p[i].abs() > self.half[i] {
                    return None;
                }
                continue;
            }
            let a = (-self.half[i] - p[i]) / dir[i];
            let b = (self.half[i] - p[i]) / dir[i];
            near = near.max(a.min(b));
            far = far.min(a.max(b));
            if near > far {
                return None;
            }
        }
        // A small aperture in the board face. No splinter geometry here.
        if let Some(hole) = self.hole {
            let r = origin + near * dir - hole;
            let along = if self.half.x < self.half.z { r.z } else { r.x };
            if (along / 0.029).powi(2) + (r.y / 0.051).powi(2) <= 1. {
                return None;
            }
        }
        Some(near)
    }
}

#[derive(Clone, Copy, Default)]
struct Links {
    ids: [Index; 4],
    n: u8,
}
impl Links {
    fn push(&mut self, id: Index) {
        self.ids[self.n as usize] = id;
        self.n += 1;
    }
    fn iter(&self) -> impl Iterator<Item = usize> + '_ {
        self.ids[..self.n as usize].iter().map(|&x| x as usize)
    }
}

#[derive(Clone)]
struct Group {
    x: f32,
    z: f32,
    span: f32,
    lever: f32,
    share: f32,
    axis: Option<bool>,
    bending: f32,
    slope: f32,
    drop: f32,
    velocity: f32,
    spring_mass: f32,
    spring_k: f32,
    stage: u8,
    below: Links,
    adjacent: Links,
    path: Links,
    depth: i8,
    mass: f32,
    capacity: f32,
    wood: f32,
    lost: f32,
    load: f32,
    ratio: f32,
    wear: f32,
    failed: bool,
    height: f32,
    speed: f32,
}

impl Group {
    fn stiffness(&self, length: f32, rigidity: f32) -> f32 {
        3. * rigidity * (1. - 0.7 * self.wear) / length.powi(3)
    }
    fn integrate(&mut self, force: f32, k: f32, mass: f32) -> bool {
        let damping = 1.12 * (k * mass).sqrt();
        self.velocity += STEP * (force - k * self.drop - damping * self.velocity) / mass;
        self.drop = (self.drop + STEP * self.velocity).max(0.);
        if (force / k - self.drop).abs() < 0.0004 && self.velocity.abs() < 0.002 {
            self.drop = force / k;
            self.velocity = 0.;
            return false;
        }
        true
    }
}

#[derive(Clone)]
pub struct House {
    boards: Box<[Board]>,
    groups: Box<[Group]>,
    order: Box<[Index]>,
    awake: bool,
}

pub struct Replay {
    pub intact: House,
    pub rays: Vec<Ray>,
    pub release: Vec<usize>,
    pub hits: Vec<u32>,
    pub fallen: Vec<usize>,
    pub failures: Vec<(usize, usize)>,
    pub sleep_tick: usize,
}

impl Replay {
    /// Input is the checked, versioned fixture written by export_replay.cjs.
    pub fn load(data: &[u8]) -> Self {
        let v: Value = serde_json::from_slice(data).expect("replay JSON");
        assert_eq!(v["version"], 1);
        let vec3 = |v: &Value| Vec3::from_array(serde_json::from_value(v.clone()).unwrap());
        let groups = v["groups"].as_array().unwrap();
        assert_eq!(groups.len(), 208);
        let links = |a: &Value| {
            let mut links = Links::default();
            for i in a.as_array().unwrap() {
                let n = i.as_u64().unwrap();
                assert!(n < groups.len() as u64);
                links.push(n as Index);
            }
            links
        };
        let groups: Box<[_]> = groups
            .iter()
            .enumerate()
            .map(|(i, g)| {
                assert_eq!(g["id"], i);
                let num = |k: &str| g[k].as_f64().unwrap() as f32;
                let stage = match g["kind"].as_str().unwrap() {
                    "Floor" => 1,
                    "Roof" => 3,
                    "Wall" | "Post" if g["level"] == 1 => 0,
                    "Wall" | "Stair" | "Balcony" => 2,
                    _ => panic!("Unexpected assembly"),
                };
                Group {
                    x: num("x"),
                    z: num("z"),
                    span: num("span"),
                    lever: 0.,
                    share: 0.,
                    axis: None,
                    bending: 0.,
                    slope: 0.,
                    drop: 0.,
                    velocity: 0.,
                    spring_mass: 0.,
                    spring_k: 0.,
                    stage,
                    below: links(&g["below"]),
                    adjacent: links(&g["adjacent"]),
                    path: Links::default(),
                    depth: -1,
                    mass: num("mass"),
                    capacity: num("capacity"),
                    wood: num("wood"),
                    lost: 0.,
                    load: 0.,
                    ratio: 0.,
                    wear: 0.,
                    failed: false,
                    height: num("height"),
                    speed: 0.,
                }
            })
            .collect();
        let mut keys = HashSet::new();
        let boards: Box<[_]> = v["boards"]
            .as_array()
            .unwrap()
            .iter()
            .map(|b| {
                let board = Board {
                    center: vec3(&b["center"]),
                    half: vec3(&b["half"]),
                    group: Index::try_from(b["assembly"].as_u64().unwrap()).unwrap(),
                    source: u32::try_from(b["source"].as_u64().unwrap()).unwrap(),
                    material: u16::try_from(b["material"].as_u64().unwrap()).unwrap(),
                    hole: None,
                    removed: false,
                };
                assert!(board.half.min_element() > 0. && groups[board.group as usize].wood > 0.);
                assert!(keys.insert(board.key()), "ambiguous board identity");
                board
            })
            .collect();
        assert_eq!(boards.len(), 1569);
        let mut intact = House {
            boards,
            order: vec![0; groups.len()].into_boxed_slice(),
            groups,
            awake: false,
        };
        intact.solve();
        assert!(intact.groups.iter().all(|g| g.depth >= 0 && g.ratio <= 1.));
        Self {
            intact,
            rays: v["rays"]
                .as_array()
                .unwrap()
                .iter()
                .map(|r| Ray(vec3(&r[0]), vec3(&r[1])))
                .collect(),
            release: serde_json::from_value(v["release"].clone()).unwrap(),
            hits: serde_json::from_value(v["expected"]["hits"].clone()).unwrap(),
            fallen: serde_json::from_value(v["expected"]["fallen"].clone()).unwrap(),
            failures: serde_json::from_value(v["expected"]["failures"].clone()).unwrap(),
            sleep_tick: serde_json::from_value(v["expected"]["sleepTick"].clone()).unwrap(),
        }
    }
}

impl House {
    pub fn bytes(&self) -> usize {
        size_of::<Self>()
            + std::mem::size_of_val(&*self.boards)
            + std::mem::size_of_val(&*self.groups)
            + std::mem::size_of_val(&*self.order)
    }
    pub fn removed(&self) -> usize {
        self.boards.iter().filter(|o| o.removed).count()
    }
    pub fn pierced(&self) -> usize {
        self.boards.iter().filter(|o| o.hole.is_some()).count()
    }
    pub fn fallen(&self) -> Vec<usize> {
        self.groups
            .iter()
            .enumerate()
            .filter_map(|(i, g)| g.failed.then_some(i))
            .collect()
    }
    pub fn sleeping(&self) -> bool {
        !self.awake
    }
    pub fn shoot(&mut self, ray: Ray) -> Option<(u32, PieceKey)> {
        let (id, t) = self
            .boards
            .iter()
            .enumerate()
            .filter(|(_, o)| !o.removed && !self.groups[o.group as usize].failed)
            .filter_map(|(i, o)| o.intersect(ray).map(|t| (i, t)))
            .min_by(|a, b| a.1.total_cmp(&b.1))?;
        let o = &mut self.boards[id];
        let result = (o.source, o.key());
        if o.hole.is_none() {
            o.hole = Some(ray.0 + ray.1 * t);
        } else {
            o.removed = true;
            self.groups[o.group as usize].lost += 8. * o.half.x * o.half.y * o.half.z;
            self.solve();
        }
        Some(result)
    }
    pub fn release(&mut self, ids: &[usize]) {
        for &id in ids {
            self.groups[id].failed = true;
        }
        self.awake = true;
        self.solve();
    }

    // Build load paths foundation-first. Floors may bridge one bay,
    // roofs two. Feed each load back down only after its dependents.
    fn solve(&mut self) {
        let mut count = 0;
        for g in &mut self.groups {
            g.depth = -1;
            g.load = g.mass;
            g.path.n = 0;
        }
        for (stage, reach) in [0, 1, 0, 2].into_iter().enumerate() {
            for depth in 0..=reach {
                for i in 0..self.groups.len() {
                    let g = &self.groups[i];
                    if g.failed || g.stage as usize != stage || g.depth >= 0 {
                        continue;
                    }
                    let links = if depth == 0 { g.below } else { g.adjacent };
                    let mut path = Links::default();
                    for j in links.iter() {
                        let d = self.groups[j].depth;
                        if d >= 0 && (depth == 0 || d == depth - 1) {
                            path.push(j as Index);
                        }
                    }
                    if stage != 0 && path.n == 0 {
                        continue;
                    }
                    self.groups[i].path = path;
                    self.groups[i].depth = depth;
                    self.order[count] = i as Index;
                    count += 1;
                }
            }
        }
        for &id in self.order[..count].iter().rev() {
            let g = &self.groups[id as usize];
            let path = g.path;
            let share = g.load / f32::from(path.n.max(1));
            for j in path.iter() {
                self.groups[j].load += share;
            }
        }
        for g in &mut self.groups {
            if g.failed {
                continue;
            }
            let fraction = if g.wood > 0. {
                (1. - g.lost / g.wood).max(0.)
            } else {
                1.
            };
            g.ratio = g.load / (fraction * g.capacity).max(0.001);
            self.awake |= g.depth < 0 || g.ratio > 1.;
        }
        // Keep the same bending axis once a floor starts to flex.
        for i in 0..self.groups.len() {
            let g = &self.groups[i];
            if g.stage != 1 || g.failed || g.depth < 0 {
                continue;
            }
            let mut missing = 0;
            let mut heaviest = None;
            for j in g.below.iter() {
                let support = &self.groups[j];
                if support.failed {
                    missing += 1;
                    if heaviest.is_none_or(|p: &Group| p.load <= support.load) {
                        heaviest = Some(support);
                    }
                }
            }
            if let Some(p) = heaviest {
                let (x, z) = ((g.x - p.x).abs(), (g.z - p.z).abs());
                let use_x = g.axis.unwrap_or(x > z);
                let floor = &mut self.groups[i];
                floor.axis = Some(use_x);
                floor.lever = if floor.depth > 0 {
                    2.7
                } else {
                    ((if use_x { x } else { z }) + 0.45).max(1.)
                };
                floor.share = missing as f32 / f32::from(floor.below.n);
            }
        }
    }

    fn springs(&mut self) {
        // Both balcony spans at a failed post share one spring displacement.
        for g in &mut self.groups {
            g.spring_mass = 0.;
            g.spring_k = 0.;
        }
        for i in 0..self.groups.len() {
            let g = &self.groups[i];
            if g.failed || g.depth < 0 || g.span == 0. {
                continue;
            }
            let (mass, k, ends) = (g.load / 2., g.stiffness(g.span, 660.), g.below);
            for j in ends.iter() {
                let post = &mut self.groups[j];
                if post.failed {
                    post.spring_k += k;
                    post.spring_mass += mass;
                }
            }
        }
        for g in &mut self.groups {
            if g.spring_k > 0. {
                self.awake |= g.integrate(9.81 * g.spring_mass, g.spring_k, g.spring_mass);
            }
            if !g.failed && g.depth >= 0 && g.lever > 0. {
                let k = g.stiffness(g.lever, 540.);
                self.awake |= g.integrate(9.81 * g.load * g.share, k, g.load);
                g.bending = k * g.drop * g.lever / 60.;
                g.slope = g.drop / 2.7;
            }
        }
        for i in 0..self.groups.len() {
            let g = &self.groups[i];
            if g.failed || g.depth < 0 || g.span == 0. {
                continue;
            }
            let [a, b, _, _] = g.below.ids;
            let delta = (self.groups[a as usize].drop - self.groups[b as usize].drop).abs();
            let span = &mut self.groups[i];
            span.bending = span.stiffness(span.span, 660.) * delta * span.span / 30.5;
            span.slope = delta / span.span;
        }
    }

    pub fn tick(&mut self) {
        if !self.awake {
            return;
        }
        self.awake = false;
        self.springs();
        let mut changed = false;
        for g in &mut self.groups {
            let demand = g.ratio.max(g.bending);
            if !g.failed && (g.depth < 0 || demand > 1.) {
                g.wear += STEP * 2.3 * (demand - 1.).max(0.);
                if g.depth < 0 || g.wear >= 1. || g.slope >= 0.24_f32.sin() {
                    g.failed = true;
                    changed = true;
                }
                self.awake = true;
            }
            if g.failed && g.height > 0. {
                g.speed += STEP * 9.81;
                g.height = (g.height - STEP * g.speed).max(0.);
                self.awake |= g.height > 0.;
            }
        }
        if changed {
            self.solve();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aperture_transmits_the_original_ray_but_leaves_solid_wood() {
        // World coordinates only. No camera, asset export or OS input.
        for half in [Vec3::new(0.02, 1., 0.1), Vec3::new(0.1, 1., 0.02)] {
            let mut plank = Board {
                center: Vec3::ZERO,
                half,
                source: 1,
                group: 0,
                material: 0,
                hole: None,
                removed: false,
            };
            let dir = if half.x < half.z { Vec3::X } else { Vec3::Z };
            let ray = Ray(-dir, dir);
            let t = plank.intersect(ray).unwrap();
            plank.hole = Some(ray.0 + t * dir);
            assert!(plank.intersect(ray).is_none());
            assert!(plank.intersect(Ray(ray.0 + 0.1 * Vec3::Y, dir)).is_some());
        }
    }
}
