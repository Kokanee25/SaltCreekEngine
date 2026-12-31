//! Native benchmark adapter. Keep the portable simulation free of FFI.
use super::{vec3, Building, Instance, Value, Vec3};
use glam::Quat;
use std::{
    ffi::c_void,
    marker::PhantomData,
    rc::Rc,
    sync::atomic::{AtomicBool, Ordering},
};
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Pose {
    p: [f32; 3],
    q: [f32; 4],
    v: [f32; 3],
    w: [f32; 3],
    asleep: u32,
}
#[repr(C)]
struct Collider {
    pose: Pose,
    size: [f32; 3],
    mass: f32,
    friction: f32,
    bounce: f32,
}
const _: () = assert!(size_of::<Pose>() == 56 && size_of::<Collider>() == 80);
#[repr(C)]
struct Strike {
    target: u32,
    source: u32,
    joules: f32,
    velocity: [f32; 3],
}
const _: () = assert!(size_of::<Strike>() == 24);
type Handle = *mut c_void;
#[link(name = "contacts")]
extern "C" {
    fn contacts_init();
    fn contacts_finish();
    fn contacts_world(fast: u32, members: u32, context: u32, min_speed: f32) -> Handle;
    fn contacts_group(w: Handle, body: *const Collider, parts: *const Collider, count: u32) -> i32;
    fn contacts_strikes(w: Handle, count: *mut u32) -> *const Strike;
    fn contacts_drop(w: Handle);
    fn contacts_add(w: Handle, b: &Collider, kind: u32) -> i32;
    fn contacts_ready(w: Handle);
    fn contacts_ground(w: Handle, p: *const f32, h: *const f32, n: u32) -> i32;
    fn contacts_release(w: Handle, idx: u32) -> i32;
    fn contacts_retire(w: Handle, idx: u32) -> i32;
    fn contacts_freeze(w: Handle, idx: u32) -> i32;
    fn contacts_step(w: Handle, out: *mut Pose, n: u32) -> i32;
}

fn fixed(p: Vec3, q: Quat, size: Vec3) -> Collider {
    assert!(p.is_finite() && q.is_normalized() && size.is_finite());
    Collider {
        pose: Pose {
            p: p.into(),
            q: q.into(),
            ..Pose::default()
        },
        size: size.into(),
        mass: 0.,
        friction: 1.,
        bounce: 0.,
    }
}

// Public controls require no game data. A shallow intersection on each
// side of a height field exercises both signs of the contact normal.
pub fn control() {
    let arg = std::env::args().nth(2).unwrap_or_else(|| "drop".into());
    let terrain = match arg.as_str() {
        "drop" | "release" => false,
        "buried" | "below" => true,
        _ => panic!("unknown control {arg}"),
    };
    let engine = Engine::new(&serde_json::json!({"boxes":[],"ground":[]}));
    let world = engine.empty(0);
    let mut block = if terrain {
        // SAFETY: 8x8 samples copied before this call returns.
        assert_eq!(
            unsafe { contacts_ground(world.ptr, [0.; 3].as_ptr(), [0.; 64].as_ptr(), 8) },
            1
        );
        let y = if arg == "below" { -0.09 } else { 0.09 };
        fixed(
            Vec3::new(0.4, y, 0.4),
            Quat::IDENTITY,
            Vec3::new(0.7, 0.775, 0.45),
        )
    } else {
        world.add(
            3,
            &fixed(
                Vec3::new(0., -0.5, 0.),
                Quat::IDENTITY,
                Vec3::new(10., 1., 10.),
            ),
        );
        fixed(
            Vec3::new(0., 2., 0.),
            Quat::IDENTITY,
            Vec3::new(1.2, 0.25, 0.5),
        )
    };
    block.mass = if terrain { 570. } else { 8. };
    block.friction = 0.8;
    block.bounce = 0.05;
    if !terrain {
        block.pose.v = [0.4, 0., 0.];
    }
    world.add(3, &block);
    let mut pose = block.pose;
    let mut frames = vec![];
    for t in 0..=180 {
        if t == 90 && arg == "release" {
            assert_ne!(pose.asleep, 0);
            // SAFETY: remove the only fixed box.
            assert_eq!(unsafe { contacts_release(world.ptr, 0) }, 1);
        }
        if t > 0 {
            // SAFETY: one live body, one output pose.
            assert_eq!(unsafe { contacts_step(world.ptr, &mut pose, 1) }, 1);
        }
        if t == 15 && !terrain {
            assert!(pose.p[1] < 1.8 && pose.p[1] > 1.5);
        }
        if t == 1 && terrain {
            assert!(
                pose.p[1] * block.pose.p[1].signum() > 0.15,
                "wrong terrain response {pose:?}"
            );
        }
        if arg == "drop" {
            assert!(pose.p[1] > 0.05 && pose.p[1] <= 2.01);
        }
        frames.push((t, pose.p, pose.v, pose.q, pose.asleep != 0));
    }
    match arg.as_str() {
        "below" | "release" => assert!(pose.asleep == 0 && pose.p[1] < -5.),
        _ => assert!(pose.asleep != 0 && (pose.p[1] - block.size[1] * 0.5).abs() < 0.03),
    }
    println!("{}", serde_json::to_string(&frames).unwrap());
}

/// Standalone bridge control. The elastic solver owns the joist until
/// release. Only then may the native world receive one free rigid body.
pub fn joist_landing() {
    use saltcreek_sim::western::flex::{Joist, Nail};
    let engine = Engine::new(&serde_json::json!({"boxes":[],"ground":[]}));
    let world = engine.empty(0);
    world.add(
        3,
        &fixed(
            Vec3::new(0., -0.5, 0.),
            Quat::IDENTITY,
            Vec3::new(20., 1., 20.),
        ),
    );
    let mut beam = Joist::new(2., 0.05, 0.2, 10e9, 10.).with_nails(vec![
        Nail::new(0.15, 8e6, 1800., 0.001),
        Nail::new(0.15, 8e6, 4000., 0.002),
        Nail::new(0.15, 8e6, 5200., 0.003),
    ]);
    assert!(beam.release_motion().is_none());
    beam.remove_post();
    let tick = (1..=300).find(|_| beam.step(2., 950.)).expect("no release");
    let release = beam.release_motion().unwrap();
    let mut c = fixed(
        Vec3::new(0., 2. - release.down_m as f32, 0.),
        Quat::from_rotation_z(-release.angle_rad as f32),
        Vec3::new(2., 0.2, 0.05),
    );
    c.mass = 10.;
    c.pose.v[1] = -release.speed_m_s as f32;
    c.pose.w[2] = -release.spin_rad_s as f32;
    assert!(c.pose.p[1] > 1.8 && c.pose.p[1] < 2. && c.pose.v[1] < 0.);
    world.add(3, &c);
    let mut pose = c.pose;
    for _ in 0..360 {
        assert!(!beam.step(2., 950.));
        // SAFETY: the world has exactly one dynamic slot and one output.
        assert_eq!(unsafe { contacts_step(world.ptr, &mut pose, 1) }, 1);
        assert!(pose.p[1] > 0.);
    }
    assert_eq!(pose.asleep, 1);
    assert!((0.015..0.12).contains(&pose.p[1]));
    println!(
        "joist release_tick={tick} drop_m={} speed_m_s={} rest_y={}",
        release.down_m, release.speed_m_s, pose.p[1]
    );
}

static IN_USE: AtomicBool = AtomicBool::new(false);
pub struct Engine {
    fast: bool,
    speed: f32,
    toughness: f32,
    breakup: Option<f32>,
    context: Vec<(u32, Collider)>,
    ground: Vec<([f32; 3], Vec<f32>, u32)>,
    _single: PhantomData<Rc<()>>,
}
impl Engine {
    pub fn new(v: &Value) -> Self {
        let mut context = Vec::new();
        for row in v["boxes"].as_array().unwrap() {
            let kind = row[0].as_u64().unwrap() as u32;
            let size = vec3(&row[3]);
            let q = Quat::from_array(serde_json::from_value(row[2].clone()).unwrap());
            assert!(match kind {
                3 => size.min_element() > 0.,
                4 => size.x > 0. && size.y >= 2. * size.x,
                5 => size.x > 0. && size.y > 0.,
                _ => false,
            });
            context.push((kind, fixed(vec3(&row[1]), q, size)));
        }
        let mut ground = vec![];
        for field in v["ground"].as_array().unwrap() {
            let rows: Vec<f32> = serde_json::from_value(field[2].clone()).unwrap();
            let n = field[1].as_u64().unwrap();
            assert!(
                (4..=1024).contains(&n)
                    && rows.len() as u64 == n * n
                    && rows.iter().all(|x| x.is_finite())
            );
            ground.push((vec3(&field[0]).into(), rows, n as u32));
        }
        let speed = v["speed"].as_f64().unwrap_or(0.) as f32;
        let toughness = v["toughness"].as_f64().unwrap_or(0.) as f32;
        assert!(
            speed.is_finite()
                && toughness.is_finite()
                && speed >= 0.
                && (speed == 0. || toughness > 0.)
        );
        assert!(!IN_USE.swap(true, Ordering::SeqCst));
        // SAFETY: this owner serializes access to Jolt's process-global factory.
        unsafe { contacts_init() }
        let fast = std::env::args_os().any(|a| a == "--fast");
        eprintln!("contact_solver={}", if fast { "fast" } else { "full" });
        Self {
            fast,
            speed,
            toughness,
            breakup: v.get("group_break_j_kg").map(|x| {
                let value = x.as_f64().unwrap() as f32;
                assert!(value.is_finite() && value > 0. && speed > 0.);
                value
            }),
            context,
            ground,
            _single: PhantomData,
        }
    }
    fn empty(&self, members: usize) -> World<'_> {
        // SAFETY: returned pointer has exclusive ownership until World::drop.
        let ptr = unsafe {
            contacts_world(
                u32::from(self.fast),
                members.try_into().unwrap(),
                (self.context.len() + self.ground.len()).try_into().unwrap(),
                self.speed,
            )
        };
        assert!(!ptr.is_null());
        World {
            ptr,
            count: 0,
            poses: vec![],
            still: vec![],
            _engine: self,
        }
    }
    pub fn create(&self, b: &Building) -> World<'_> {
        let w = self.empty(b.len());
        let ptr = w.ptr;
        for i in 0..b.len() {
            let (center, basis, size) = b.world_box(i);
            w.add(3, &fixed(center, Quat::from_mat3(&basis), size));
        }
        for (k, x) in &self.context {
            w.add(*k, x);
        }
        // SAFETY: arrays checked above, copied by Jolt during construction.
        unsafe {
            for (p, h, n) in &self.ground {
                assert_eq!(contacts_ground(ptr, p.as_ptr(), h.as_ptr(), *n), 1);
            }
            contacts_ready(ptr);
        }
        w
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        // SAFETY: all worlds borrow this single owner.
        unsafe { contacts_finish() }
        IN_USE.store(false, Ordering::SeqCst);
    }
}
struct Rest {
    point: Vec3,
    since: usize,
    reach: f32,
    frozen: bool,
}
pub struct World<'a> {
    ptr: Handle,
    count: usize,
    poses: Vec<Pose>,
    still: Vec<Rest>,
    _engine: &'a Engine,
}
impl Drop for World<'_> {
    fn drop(&mut self) {
        // SAFETY: unique pointer created in Engine::create.
        unsafe { contacts_drop(self.ptr) }
    }
}
impl World<'_> {
    fn add(&self, kind: u32, c: &Collider) {
        // SAFETY: the ABI copies one initialized collider and stores no reference.
        assert_eq!(unsafe { contacts_add(self.ptr, c, kind) }, 1);
    }
    pub fn advance(&mut self, h: &Instance, t: usize) {
        for &(_, id) in &h.failures()[self.count..] {
            // SAFETY: fixed colliders were added in member order and IDs are range checked in C++.
            assert_eq!(unsafe { contacts_release(self.ptr, id as u32) }, 1);
        }
        self.count = h.failures().len();
        for f in &h.pieces()[self.poses.len()..] {
            let mut c = fixed(f.center, Quat::from_mat3(&f.basis), f.size);
            c.mass = f.mass;
            c.friction = 0.8;
            c.bounce = 0.05;
            c.pose.v = f.linear.into();
            c.pose.w = f.angular.into();
            if f.group.is_empty() {
                self.add(3, &c);
            } else {
                let parts: Vec<_> = f
                    .group
                    .iter()
                    .map(|&id| {
                        let (p, r, size) = h.building().world_box(id);
                        fixed(p - f.center, Quat::from_mat3(&r), size)
                    })
                    .collect();
                // SAFETY: the parts slice lives through synchronous shape construction.
                assert_eq!(
                    unsafe {
                        contacts_group(
                            self.ptr,
                            &c,
                            parts.as_ptr(),
                            parts.len().try_into().unwrap(),
                        )
                    },
                    1
                );
            }
            self.poses.push(c.pose);
            self.still.push(Rest {
                point: f.center,
                since: t,
                reach: 0.5 * f.size.length(),
                frozen: false,
            });
        }
        // Tick zero is sampled at command time. Later launches happen
        // within the step, before that tick's observation boundary.
        if t == 0 || self.poses.is_empty() {
            return;
        }
        // SAFETY: length equals the number of live dynamic/held handles.
        // C++ checks this before writing and never retains the buffer.
        assert_eq!(
            unsafe { contacts_step(self.ptr, self.poses.as_mut_ptr(), self.poses.len() as u32) },
            1
        );
        self.rest(t);
    }
    pub fn feedback(&mut self, h: &mut Instance) {
        assert!(self._engine.speed > 0.);
        let mut count = 0;
        // SAFETY: Jolt has finished. The world's buffer remains valid until
        // the next update and we copy its contents before mutating the graph.
        let ptr = unsafe { contacts_strikes(self.ptr, &mut count) };
        if count == 0 {
            return;
        }
        let contacts = unsafe { std::slice::from_raw_parts(ptr, count as usize) };
        let hits: Vec<_> = contacts
            .iter()
            .filter(|hit| (hit.target as usize) < h.building().len())
            .map(|hit| (hit.target as usize, hit.joules, Vec3::from(hit.velocity)))
            .collect();
        // Copy candidates before removing any body from the physics world.
        if let Some(limit) = self._engine.breakup {
            let candidates: Vec<_> = contacts
                .iter()
                .filter_map(|hit| {
                    let i = hit.source as usize;
                    let part = &h.pieces()[i];
                    (part.group.len() > 1 && hit.joules >= limit * part.mass).then_some(i)
                })
                .collect();
            for i in candidates {
                let p = &mut self.poses[i];
                if p.asleep >= 2 {
                    continue;
                }
                if h.disassemble(
                    i,
                    Vec3::from(p.p),
                    glam::Mat3::from_quat(Quat::from_array(p.q).normalize()),
                    Vec3::from(p.v),
                    Vec3::from(p.w),
                ) {
                    // SAFETY: slot i is live and the native step has returned.
                    assert_eq!(unsafe { contacts_retire(self.ptr, i as u32) }, 1);
                    p.asleep = 3;
                }
            }
        }
        h.land(&hits, self._engine.toughness);
    }
    pub fn lost(&self) -> usize {
        self.poses.iter().filter(|p| p.asleep == 2).count()
    }
    pub fn awake(&self) -> usize {
        self.poses.iter().filter(|p| p.asleep == 0).count()
    }
    pub fn quiet(&self, h: &Instance) -> bool {
        self.poses.len() == h.pieces().len() && self.poses.iter().all(|p| p.asleep != 0)
    }
    fn rest(&mut self, t: usize) {
        // Western samples the pile over half-second sweeps. Bodies moving
        // out of a 3 cm neighbourhood restart their timer.
        let len = self.poses.len();
        let batch = len.div_ceil(30);
        let first = (t % 30) * batch;
        for i in first..(first + batch).min(len) {
            let idx = len - 1 - i;
            let s = &mut self.still[idx];
            let p = &mut self.poses[idx];
            if p.asleep == 0 {
                s.frozen = false;
            }
            if s.frozen || p.asleep != 0 {
                continue;
            }
            let at = Vec3::from(p.p);
            if s.point.distance(at) > 0.03 {
                s.point = at;
                s.since = t;
            }
            let speed = Vec3::from(p.v).length() + s.reach * Vec3::from(p.w).length();
            if t - s.since >= if speed < 0.01 { 120 } else { 90 } {
                // SAFETY: the index refers to an existing piece, no deletion.
                match unsafe { contacts_freeze(self.ptr, idx as u32) } {
                    1 => {}
                    2 => continue,
                    _ => panic!("unknown fragment"),
                }
                s.frozen = true;
                p.asleep = 1;
                p.v = [0.; 3];
                p.w = [0.; 3];
            }
        }
    }
}
pub struct Trace {
    poses: Vec<Vec<Pose>>,
    transitions: Vec<Vec<(usize, bool)>>,
}
fn metric(name: &str, mut v: Vec<f32>) {
    assert!(!v.is_empty() && v.iter().all(|x| x.is_finite()));
    v.sort_by(f32::total_cmp);
    println!(
        "{} n={} median={:.6} p95={:.6} worst={:.6}",
        name,
        v.len(),
        v[v.len().div_ceil(2) - 1],
        v[(95 * v.len()).div_ceil(100) - 1],
        v.last().unwrap()
    );
}
impl Trace {
    pub fn new() -> Self {
        Self {
            poses: vec![],
            transitions: vec![],
        }
    }
    pub fn sample(&mut self, w: &World, t: usize) {
        assert_eq!(self.poses.len(), t);
        for (i, p) in w.poses.iter().enumerate() {
            if i == self.transitions.len() {
                self.transitions.push(vec![]);
            }
            let asleep = p.asleep != 0;
            if self.transitions[i].last().is_none_or(|&(_, a)| a != asleep) {
                self.transitions[i].push((t, asleep));
            }
        }
        self.poses.push(w.poses.clone());
    }
    pub fn check(&self, b: &Building, h: &Instance, c: &Value) {
        let ds = c["debris"].as_array().unwrap();
        assert_eq!(ds.len(), h.pieces().len());
        let mut times = vec![];
        let mut distance = vec![];
        let mut angle = vec![];
        let mut velocity = vec![];
        let mut final_pos = vec![];
        let mut final_rot = vec![];
        let mut groups = std::collections::BTreeMap::new();
        let mut within = 0;
        let mut equal = 0;
        let mut last = 0;
        let mut reference_last = 0;
        for (i, d) in ds.iter().enumerate() {
            let f = &h.pieces()[i];
            assert_eq!(d["members"][0], b.id(f.source));
            assert_eq!(d["first"], f.tick);
            assert_eq!(d["shapes"].as_array().unwrap().len(), 1);
            assert!(vec3(&d["shapes"][0]["size"]).abs_diff_eq(f.size, 1e-5));
            let t = &self.transitions[i];
            let expected: Vec<(usize, bool)> =
                serde_json::from_value(d["sleep_transitions"].clone()).unwrap();
            if *t == expected {
                equal += 1;
            }
            let &(settle, asleep) = t.last().unwrap();
            assert!(asleep, "unsettled fragment {i}");
            let target = expected.last().unwrap().0;
            times.push(settle.abs_diff(target) as f32);
            last = last.max(settle);
            reference_last = reference_last.max(target);
            let samples = d["samples"].as_array().unwrap();
            let measure = |p: &Pose, row: &Value| {
                let pos = Vec3::from(p.p).distance(vec3(&row[1]));
                let q = Quat::from_array(serde_json::from_value(row[2].clone()).unwrap());
                let degrees = Quat::from_array(p.q)
                    .normalize()
                    .angle_between(q.normalize())
                    .to_degrees();
                (pos, degrees)
            };
            for row in samples {
                let tick = row[0].as_u64().unwrap() as usize;
                let p = &self.poses[tick][i];
                let (pos, deg) = measure(p, row);
                distance.push(pos);
                angle.push(deg);
                velocity.push(Vec3::from(p.v).distance(vec3(&row[3])));
            }
            let (pos, deg) = measure(&self.poses.last().unwrap()[i], samples.last().unwrap());
            let matched = usize::from(pos <= 0.05 && deg <= 5.);
            within += matched;
            let category = b.id(f.source).split('/').nth(1).unwrap_or("other");
            let group = groups.entry(category).or_insert((0usize, 0usize));
            group.0 += matched;
            group.1 += 1;
            final_pos.push(pos);
            final_rot.push(deg);
        }
        println!(
            "settled={} last={} reference_last={} identical_transitions={} final_5cm_5deg={}",
            ds.len(),
            last,
            reference_last,
            equal,
            within
        );
        for (category, (hits, total)) in groups {
            println!("group={category} final_5cm_5deg={hits}/{total}");
        }
        let matches = equal == ds.len()
            && distance.iter().all(|&e| e <= 0.05)
            && angle.iter().all(|&e| e <= 5.)
            && within == ds.len();
        println!(
            "contact_parity={} timings={}",
            matches,
            if matches { "matched" } else { "diagnostic" }
        );
        metric("sample_m", distance);
        metric("sample_deg", angle);
        metric("sample_mps", velocity);
        metric("end_m", final_pos);
        metric("end_deg", final_rot);
        metric("sleep_delta_ticks", times);
    }
    pub fn verify(&self, w: &World, t: usize) {
        assert_eq!(
            self.poses[t], w.poses,
            "non-deterministic contact replay at tick {t}"
        );
    }
}

// Project the released deck onto a single Jolt compound at its current
// displacement, orientation and velocities. +x across, +z toward street.
pub fn balcony_landing() {
    use saltcreek_sim::western::balcony::{post_targets, release_control};
    let (tick, deck) = release_control(&post_targets());
    let motion = deck.release_motion().unwrap();
    let [drop, sx, sz] = motion.displacement.map(|v| v as f32);
    let [down, wx, wz] = motion.rate.map(|v| v as f32);
    let engine = Engine::new(&serde_json::json!({"boxes":[],"ground":[]}));
    let world = engine.empty(0);
    let block = |p: [f32; 3], s: [f32; 3]| fixed(p.into(), Quat::IDENTITY, s.into());
    world.add(3, &block([0., -0.5, 0.], [20., 1., 20.]));
    let mut parts = Vec::new();
    for i in 0..5 {
        parts.push(block([i as f32 * 0.6 - 1.2, -0.08, 0.], [0.05, 0.16, 2.]));
    }
    for i in 0..8 {
        parts.push(block(
            [0., 0.016, i as f32 * 0.25 - 0.875],
            [2.4, 0.032, 0.25],
        ));
    }
    for z in [-1., 1.] {
        parts.push(block([0., -0.22, z], [2.4, 0.12, 0.05]));
    }
    for x in [-1.2, 0., 1.2] {
        parts.push(block([x, 0.482, 0.975], [0.05, 0.90, 0.05]));
    }
    parts.push(block([0., 0.9695, 0.975], [2.4, 0.075, 0.05]));
    let mut body = fixed(
        Vec3::new(0., 2.78 - drop, 0.),
        Quat::from_scaled_axis(Vec3::new(sz, 0., -sx)),
        Vec3::new(2.45, 1.3, 2.05),
    );
    body.mass = (deck.weight() / 9.81) as f32;
    body.pose.v = [0., -down, 0.];
    body.pose.w = [wz, 0., -wx];
    // SAFETY: all parts live until Jolt copies their box geometry.
    assert_eq!(
        unsafe { contacts_group(world.ptr, &body, parts.as_ptr(), parts.len() as u32) },
        1
    );
    let mut pose = body.pose;
    let mut sleep = None;
    for t in 1..=600 {
        // SAFETY: a single compound occupies the single output slot.
        assert_eq!(unsafe { contacts_step(world.ptr, &mut pose, 1) }, 1);
        assert!(pose.p[1] > 0.);
        if t == 15 {
            assert!(pose.p[1] < body.pose.p[1] - 0.2);
        }
        if pose.asleep != 0 {
            sleep = Some(t);
            break;
        }
    }
    println!(
        "balcony release={tick} parts={} sleep={sleep:?} final_y={}",
        parts.len(),
        pose.p[1]
    );
    assert!(sleep.is_some() && (0.22..0.34).contains(&pose.p[1]));
}
