use super::scene::*;
use glam::{vec3, Quat, Vec3};
use serde_json::Value;
use std::f32::consts::TAU;
const CLEAR: Paint = [0.9, 0.96, 1., 8.];
const VARNISH: Paint = [0.24, 0.084, 0.028, 7.];
const Y: Vec3 = Vec3::Y;
const VELVET: Paint = [0.335, 0.016, 0.018, 0.];

impl Scene {
    fn bottle(&mut self, p: Vec3, i: usize) {
        let glass = [
            [0.065, 0.12, 0.034, 5.],
            [0.20, 0.062, 0.009, 5.],
            [0.032, 0.074, 0.059, 5.],
            [0.255, 0.10, 0.02, 5.],
        ][i % 4];
        let h = 0.163 + 0.021 * (i % 4) as f32;
        let mut glass = glass;
        glass[3] = 16.;
        self.tube(p + Y * (h + 0.091), 0.02, 0.006, glass);
        for t in [0.021, 0.133, 0.142] {
            self.tube(p + Y * t, 0.0425, 0.003, glass);
        }
        self.tube(p + Y * h * 0.5, 0.042, h, glass);
        self.oval(p + Y * h, vec3(0.084, 0.079, 0.084), glass);
        self.tube(p + Y * (h + 0.055), 0.017, 0.095, glass);
        self.tube(
            p + Y * (h + 0.107),
            0.021,
            0.022,
            if i % 3 == 0 { RED } else { BRASS },
        );
        self.tube(p + Y * (h + 0.121), 0.014, 0.013, DARK);
        self.tube(p + Y * 0.009, 0.043, 0.010, glass);
        if i % 4 != 0 {
            self.tube(p + Y * 0.104, 0.0428, 0.076, [0.385, 0.258, 0.124, 14.]);
        }
    }
    fn lamp(&mut self, p: Vec3, power: f32) {
        for (y, r, h) in [
            (0.009, 0.096, 0.018),
            (0.023, 0.082, 0.011),
            (0.038, 0.051, 0.023),
            (0.093, 0.075, 0.006),
            (0.171, 0.061, 0.012),
        ] {
            self.tube(p + Y * y, r, h, BRASS);
        }
        if power > 1. {
            self.lathe(
                p,
                &[
                    (30., 35.),
                    (40., 39.),
                    (47., 53.),
                    (56., 67.),
                    (71., 73.),
                    (87., 74.),
                    (96., 72.),
                    (106., 68.),
                    (119., 61.),
                    (126., 51.),
                    (130., 46.),
                ],
                48,
                0.031,
                BRASS,
            );
        } else {
            self.oval(p + Y * 0.091, vec3(0.145, 0.128, 0.145), BRASS);
        }
        self.tube(p + Y * 0.208, 0.009, 0.013, [0.008, 0.005, 0.002, 0.]);
        self.tube(p + Y * 0.154, 0.051, 0.053, IRON);
        for j in 0..24 {
            let r = Quat::from_rotation_y(j as f32 * TAU / 24.);
            self.add(
                p + r * vec3(0.051, 0.155, 0.),
                vec3(0.006, 0.021, 0.006),
                r,
                0.,
                BRASS,
            );
        }
        for h in [0.136, 0.166, 0.181] {
            self.tube(p + Y * h, 0.054, 0.004, BRASS);
        }
        self.line(
            p + Y * 0.141,
            p + vec3(0.088, 0.141, 0.),
            0.006,
            0.006,
            BRASS,
            true,
        );
        self.line(
            p + vec3(0.087, 0.141, 0.),
            p + vec3(0.094, 0.141, 0.),
            0.028,
            0.028,
            BRASS,
            true,
        );
        self.tube(p + Y * 0.19, 0.027, 0.024, BRASS);
        self.tube(p + Y * 0.205, 0.01, 0.016, IRON);
        self.oval(p + Y * 0.241, vec3(0.03, 0.059, 0.03), GLOW);
        self.oval(
            p + Y * 0.27 + Vec3::X * 0.004,
            vec3(0.014, 0.061, 0.014),
            GLOW,
        );
        if power > 1. {
            self.lathe(
                p,
                &[
                    (172., 49.),
                    (179., 51.),
                    (184., 50.),
                    (192., 53.),
                    (211., 64.),
                    (230., 68.),
                    (251., 68.),
                    (270., 63.),
                    (292., 52.),
                    (309., 41.),
                    (327., 36.),
                    (355., 35.),
                    (384., 38.),
                    (400., 42.),
                    (408., 44.),
                ],
                36,
                0.,
                CLEAR,
            );
        } else {
            self.oval(p + Y * 0.25, vec3(0.132, 0.177, 0.132), CLEAR);
            self.tube(p + Y * 0.353, 0.041, 0.114, CLEAR);
        }
        self.tube(p + Y * 0.408, 0.047, 0.009, BRASS);
        for (h, r) in [
            (0.033, 0.076),
            (0.055, 0.062),
            (0.116, 0.07),
            (0.127, 0.061),
            (0.402, 0.044),
            (0.413, 0.045),
        ] {
            self.tube(p + Y * h, r, 0.003, BRASS);
        }
        self.lights.push((p + Y * 0.252).extend(power));
    }
    fn tumbler(&mut self, p: Vec3, height: f32) {
        self.tube(p + Y * (height * 0.5), 0.039, height, CLEAR);
        self.tube(p + Y * 0.006, 0.039, 0.012, [0.064, 0.041, 0.017, 5.]);
        for j in 0..16 {
            let edge =
                |k: i32| p + Quat::from_rotation_y(k as f32 * TAU / 16.) * vec3(0.038, height, 0.);
            self.beam(edge(j), edge(j + 1), 0.0025, [0.64, 0.56, 0.46, 5.]);
        }
        self.tube(
            p + Y * (0.012 + height * 0.16),
            0.037,
            height * 0.32,
            [0.105, 0.026, 0.002, 17.],
        );
    }
    fn table(&mut self, p: Vec3, n: i32, facing: f32) {
        self.tube(p + Y * 0.706, 0.735, 0.095, DARK);
        self.tube(p + Y * 0.748, 0.754, 0.043, VARNISH);
        self.tube(p + Y * 0.68, 0.739, 0.008, BRASS);
        self.tube(p + Y * 0.715, 0.748, 0.022, OAK);
        for i in 0..32 {
            let dir = Quat::from_rotation_y(i as f32 * TAU / 32.);
            self.oval(
                p + dir * vec3(0.716, 0.769, 0.),
                vec3(0.018, 0.005, 0.018),
                BRASS,
            );
        }
        self.tube(p + Y * 0.77, 0.678, 0.005, BRASS);
        self.tube(p + Y * 0.774, 0.668, 0.006, FELT);
        for (h, r, d) in [
            (0.34, 0.099, 0.64),
            (0.19, 0.14, 0.08),
            (0.56, 0.15, 0.1),
            (0.629, 0.22, 0.08),
        ] {
            self.tube(p + Y * h, r, d, OAK);
        }
        for i in 0..n {
            let q =
                Quat::from_rotation_y(i as f32 * TAU / n as f32 + facing + 0.09 * (i % 2) as f32);
            let cp = p + q * vec3(0., 0., 0.978 + 0.09 * (i % 3) as f32);
            self.beam(p + Y * 0.17, p + q * vec3(0., 0.056, 0.45), 0.1, OAK);
            self.add(cp + Y * 0.46, vec3(0.44, 0.055, 0.446), q, 0., OAK);
            for x in [-0.18, 0.18] {
                for z in [-0.17, 0.17] {
                    let g = cp + q * vec3(x, 0., z);
                    self.line(
                        g + q * vec3(x * 0.12, 0.015, z * 0.17),
                        g + Y * 0.457,
                        0.047,
                        0.047,
                        OAK,
                        true,
                    );
                    self.oval(g + Y * 0.31, vec3(0.071, 0.119, 0.071), DARK);
                    if z > 0. {
                        self.beam(
                            g + Y * 0.46,
                            g + Y * 1.022 + q * vec3(0., 0., 0.055),
                            0.045,
                            OAK,
                        );
                    }
                }
                self.beam(
                    cp + q * vec3(x, 0.2, -0.18),
                    cp + q * vec3(x, 0.2, 0.18),
                    0.031,
                    OAK,
                );
            }
            for j in -2..=2 {
                self.line(
                    cp + q * vec3(j as f32 * 0.058, 0.48, 0.17),
                    cp + q * vec3(j as f32 * 0.058, 0.955, 0.218),
                    0.021,
                    0.021,
                    OAK,
                    true,
                );
            }
            self.add(
                cp + q * vec3(0., 0.966, 0.223),
                vec3(0.439, 0.12, 0.049),
                q,
                0.,
                OAK,
            );
            for k in 0..3 {
                let m = p + q * vec3(-0.07 + k as f32 * 0.046, 0.78 + 0.001 * k as f32, 0.44);
                let rot = q * Quat::from_rotation_y(k as f32 * 0.21);
                self.add(m, vec3(0.062, 0.001, 0.09), rot, 0., [0.9, 0.78, 0.57, 0.]);
                self.add(
                    m + Y * 0.0009,
                    vec3(0.052, 0.001, 0.079),
                    rot,
                    0.,
                    [0.39, 0.009, 0.007, 13.],
                );
            }
            let stack = p + q * vec3(0.19, 0.78, 0.255);
            for j in 0..(3 + i % 4) {
                let top = stack + vec3(0.001 * (j as f32).sin(), j as f32 * 0.006, 0.);
                let color = if i % 2 == 0 {
                    [0.33, 0.012, 0.006, 0.]
                } else {
                    [0.71, 0.57, 0.39, 0.]
                };
                self.tube(top, 0.024, 0.005, color);
                self.tube(top + Y * 0.0025, 0.020, 0.001, DARK);
            }
        }
        self.bottle(p + vec3(-0.11, 0.778, 0.04), 1);
        for z in [-0.18, 0.22] {
            self.tumbler(p + vec3(0.127, 0.777, z), 0.089);
        }
    }
    pub fn furnish(&mut self, s: &Value) {
        let floor = num(&s["levels"]["ground"]["top"]);
        let upper = num(&s["levels"]["upper"]["top"]);
        for fixture in list(&s["fixtures"]) {
            let rep = &fixture["repeat"];
            for i in 0..num(&rep["count"]) as i32 {
                let p = point(&fixture["at"], floor) + point(&rep["step"], 0.) * i as f32;
                if fixture["kit"] == "bar" {
                    // Rounded drink rail, inset bead and fluted panel stiles.
                    for (x, y, d, c) in [
                        (0.429, 1.062, 0.064, VARNISH),
                        (0.412, 1.022, 0.015, BRASS),
                        (0.352, 0.936, 0.029, OAK),
                    ] {
                        self.line(p + vec3(x, y, -1.5), p + vec3(x, y, 1.5), d, d, c, true);
                    }
                    for k in 0..=5 {
                        if k == 0 && i != 0 {
                            continue;
                        }
                        let post = p + vec3(0.334, 0., -1.5 + 0.6 * k as f32);
                        self.block(post + Y * 0.55, vec3(0.072, 0.79, 0.076), DARK);
                        for t in [-0.024, 0., 0.024] {
                            self.tube(post + vec3(0.036, 0.55, t), 0.011, 0.62, OAK);
                        }
                        for y in [0.208, 0.881] {
                            self.block(post + Y * y, vec3(0.105, 0.057, 0.11), OAK);
                            self.block(post + Y * (y + 0.029), vec3(0.108, 0.009, 0.113), BRASS);
                        }
                    }
                    self.block(p + Y * 0.506, vec3(0.57, 1.01, 3.), DARK);
                    for j in -2..=2 {
                        let f = p + vec3(0.293, 0.535, j as f32 * 0.6);
                        for (x, h, w, c) in [
                            (0., 0.837, 0.558, OAK),
                            (0.01, 0.767, 0.49, DARK),
                            (0.023, 0.715, 0.436, OAK),
                        ] {
                            self.block(f + Vec3::X * x, vec3(0.021, h, w), c);
                        }
                        self.line(
                            p + vec3(0.295, 0.12, j as f32 * 0.6),
                            p + vec3(0.51, 0.18, j as f32 * 0.6),
                            0.023,
                            0.023,
                            BRASS,
                            true,
                        );
                    }
                    for (y, w, h, c) in [
                        (0.09, 0.69, 0.154, OAK),
                        (0.994, 0.71, 0.065, OAK),
                        (1.031, 0.875, 0.045, DARK),
                        (1.073, 0.87, 0.044, VARNISH),
                    ] {
                        self.block(p + Y * y, vec3(w, h, 3.), c);
                    }
                    self.line(
                        p + vec3(0.507, 0.184, -1.5),
                        p + vec3(0.507, 0.184, 1.5),
                        0.052,
                        0.052,
                        BRASS,
                        true,
                    );
                } else {
                    self.block(
                        p + vec3(-0.182, 1.801, 0.),
                        vec3(0.012, 1.63, 2.42),
                        [0.65, 0.56, 0.36, 15.],
                    );
                    for (y, w) in [(1.445, 0.365), (1.945, 0.365), (2.6, 0.447), (2.83, 0.622)] {
                        self.block(
                            p + vec3(w * 0.5 - 0.05, y, 0.),
                            vec3(0.023, 0.014, 2.5),
                            BRASS,
                        );
                    }
                    for k in 0..13 {
                        self.block(
                            p + vec3(0.183, 2.706, k as f32 * 0.19 - 1.14),
                            vec3(0.087, 0.092, 0.073),
                            DARK,
                        );
                    }
                    self.block(p + vec3(-0.234, 1.37, 0.), vec3(0.081, 2.74, 2.5), DARK);
                    self.block(p + Y * 0.47, vec3(0.525, 0.94, 2.5), OAK);
                    for (h, w, d) in [
                        (0.96, 0.63, 0.06),
                        (1.436, 0.365, 0.058),
                        (1.936, 0.365, 0.058),
                        (2.62, 0.45, 0.087),
                        (2.734, 0.57, 0.128),
                        (2.81, 0.622, 0.037),
                    ] {
                        self.block(
                            p + vec3(if h > 1. { -0.056 } else { 0. }, h, 0.),
                            vec3(w, d, 2.5),
                            OAK,
                        );
                    }
                    for z in [-1.235, 0., 1.235] {
                        self.block(p + vec3(0.018, 1.798, z), vec3(0.24, 1.66, 0.106), OAK);
                        for t in [-0.03, 0., 0.03] {
                            self.tube(p + vec3(0.143, 1.791, z + t), 0.014, 1.346, VARNISH);
                        }
                        for h in [1.087, 2.486, 2.55] {
                            self.block(p + vec3(0.023, h, z), vec3(0.284, 0.045, 0.184), BRASS);
                        }
                    }
                    for z in [-0.615, 0.615] {
                        let pos =
                            |t: f32| p + vec3(0.074, 2.222 + t.sin() * 0.393, z + t.cos() * 0.597);
                        for j in 0..14 {
                            let bead = vec3(0.038, 0., 0.);
                            self.beam(
                                pos(j as f32 * TAU / 28.) + bead,
                                pos((j + 1) as f32 * TAU / 28.) + bead,
                                0.013,
                                BRASS,
                            );
                            self.beam(
                                pos(j as f32 * TAU / 28.),
                                pos((j + 1) as f32 * TAU / 28.),
                                0.067,
                                OAK,
                            );
                        }
                    }
                }
            }
        }
        for table in list(&s["furniture"]) {
            self.table(
                point(
                    &table["at"],
                    if table["level"] == "upper" {
                        upper
                    } else {
                        floor
                    },
                ),
                num(&table["chairs"]) as i32,
                table["facing"].as_f64().unwrap_or(0.).to_radians() as f32,
            );
        }
        let stage = &s["stage"];
        let r = &stage["rect"];
        let y = floor + num(&stage["height"]);
        let (l, z, right, back) = (num(&r[0]), num(&r[1]), num(&r[2]), num(&r[3]));
        let mid = (l + right) * 0.5;
        self.block(
            vec3(mid, (y + floor) * 0.5, (z + back) * 0.5),
            vec3(right - l, y - floor, back - z),
            DARK,
        );
        self.block(
            vec3(mid, y - 0.03, (z + back) * 0.5),
            vec3(right - l + 0.08, 0.06, back - z + 0.1),
            OAK,
        );
        for x in [l, right] {
            self.block(vec3(x, y + 1.34, z + 0.265), vec3(0.17, 2.68, 0.42), OAK);
        }
        for i in 0..56 {
            self.tube(
                vec3(
                    l + 0.097 + (right - l - 0.20) * i as f32 / 55.,
                    y + 1.24,
                    z + 0.358 + (i % 2) as f32 * 0.05,
                ),
                0.068,
                2.46,
                VELVET,
            );
        }
        self.block(
            vec3(mid, y + 2.466, z + 0.252),
            vec3(right - l + 0.22, 0.275, 0.46),
            OAK,
        );
        for k in 0..3 {
            self.block(
                vec3(
                    3.5,
                    floor + 0.124 + k as f32 * 0.25,
                    z - 0.625 + k as f32 * 0.25,
                ),
                vec3(1., 0.247, 0.25),
                OAK,
            );
        }
        for v in list(&s["lamps"]["on_bar"]) {
            self.lamp(point(v, floor + 1.095), 1.95);
        }
        // One in-use place, with a pair of mismatched bottles and loose coins.
        let counter = point(&s["lamps"]["on_bar"][0], floor + 1.095);
        self.bottle(counter + vec3(0.064, 0., 0.391), 2);
        self.bottle(counter + vec3(-0.287, 0., -0.197), 1);
        self.tumbler(counter + vec3(0.169, 0., 0.123), 0.101);
        for (j, (x, z)) in [
            (0.217, -0.128),
            (0.261, -0.15),
            (0.213, -0.171),
            (0.217, -0.128),
        ]
        .iter()
        .enumerate()
        {
            let base = counter + vec3(*x, 0.002 + if j == 3 { 0.004 } else { 0. }, *z);
            self.tube(base, 0.018, 0.004, BRASS);
            self.tube(base + Y * 0.002, 0.014, 0.0007, [0.38, 0.206, 0.061, 2.]);
        }
        let wheel = &s["lamps"]["chandelier"];
        let center = point(&wheel["at"], floor + num(&wheel["y"]));
        self.tube(
            center + Y * ((8.26 - center.y) * 0.5),
            0.021,
            8.26 - center.y,
            IRON,
        );
        let n = num(&wheel["lamps"]) as i32;
        let rim = |i: i32| {
            center
                + Quat::from_rotation_y(i as f32 * TAU / n as f32) * Vec3::X * num(&wheel["radius"])
        };
        for i in 0..n {
            self.beam(rim(i), rim(i + 1), 0.062, IRON);
            self.beam(center, rim(i), 0.047, IRON);
            self.beam(center + Y * 0.845, rim(i), 0.013, BRASS);
            self.lamp(rim(i), 0.31);
        }
        for batch in ["S1", "S5", "stage"] {
            for prop in list(&s["dressing"]["batches"][batch]) {
                let p = xyz(&prop["at"]) + Y * floor;
                if prop["row"].is_object() {
                    let row = &prop["row"];
                    let step = xyz(&row["step"]);
                    for i in 0..num(&row["count"]) as usize {
                        let q = p + step * i as f32;
                        if row["kits"][0] == "schooner" || row["kits"][0] == "shot_glass" {
                            self.tumbler(q, 0.116);
                        } else {
                            self.bottle(q, i + (p.z * 10.) as usize);
                        }
                    }
                } else {
                    match prop["kit"].as_str().unwrap_or("") {
                        "liquor_quart" | "decanter" => self.bottle(p, 3),
                        "shot_glass" | "schooner" => self.tumbler(p, 0.108),
                        "work_board" => {
                            self.block(p + Y * 0.473, vec3(0.55, 0.944, 2.99), DARK);
                            self.block(p + Y * 0.964, vec3(0.6, 0.04, 2.99), OAK);
                        }
                        "till_drawer" => {
                            self.block(p + Y * 0.095, vec3(0.376, 0.19, 0.486), DARK);
                            self.block(p + Y * 0.199, vec3(0.398, 0.021, 0.51), OAK);
                            self.block(p + vec3(0.193, 0.096, 0.), vec3(0.019, 0.15, 0.442), OAK);
                            self.oval(p + vec3(0.217, 0.096, 0.), vec3(0.049, 0.034, 0.061), BRASS);
                        }
                        "gold_scales" => {
                            self.block(p + Y * 0.034, vec3(0.283, 0.068, 0.56), DARK);
                            self.tube(p + Y * 0.265, 0.017, 0.42, BRASS);
                            self.block(p + Y * 0.43, vec3(0.025, 0.024, 0.429), BRASS);
                            self.oval(p + Y * 0.484, vec3(0.046, 0.055, 0.046), BRASS);
                            for side in [-0.201, 0.201] {
                                let pan = p + Vec3::Z * side;
                                self.oval(pan + Y * 0.187, vec3(0.177, 0.033, 0.177), BRASS);
                                for j in 0..3 {
                                    let r = Quat::from_rotation_y(j as f32 * TAU / 3.);
                                    self.beam(
                                        pan + Y * 0.43,
                                        pan + r * vec3(0.081, 0.19, 0.),
                                        0.005,
                                        BRASS,
                                    );
                                }
                            }
                        }
                        "spittoon" => {
                            self.oval(p + Y * 0.094, vec3(0.274, 0.185, 0.274), BRASS);
                            self.tube(p + Y * 0.18, 0.081, 0.072, BRASS);
                            self.tube(p + Y * 0.212, 0.12, 0.017, BRASS);
                            self.tube(p + Y * 0.22, 0.105, 0.004, IRON);
                        }
                        "footlight" => {
                            self.tube(p + Y * 0.033, 0.073, 0.066, BRASS);
                            self.oval(p + Y * 0.102, vec3(0.041, 0.078, 0.041), GLOW);
                            self.tube(p + Y * 0.113, 0.056, 0.105, CLEAR);
                            self.lights.push((p + Y * 0.10).extend(0.115));
                        }
                        "hanging_lamp" => {
                            let ceiling = if p.y < upper {
                                upper
                            } else {
                                num(&s["levels"]["plate"])
                            };
                            self.line(p + Y * 0.473, p.with_y(ceiling), 0.014, 0.014, IRON, true);
                            self.tube(p + Y * 0.466, 0.068, 0.039, BRASS);
                            self.oval(p + Y * 0.445, vec3(0.278, 0.048, 0.278), IRON);
                            for side in [-0.086, 0.086] {
                                self.beam(
                                    p + Vec3::X * side,
                                    p + vec3(side, 0.44, 0.),
                                    0.009,
                                    BRASS,
                                );
                            }
                            self.lamp(p, 0.41);
                        }
                        "box_stove" => {
                            for y in [0.201, 0.257, 0.698, 0.752, 0.838] {
                                self.block(
                                    p + Y * y,
                                    vec3(0.655, 0.016, 0.908),
                                    [0.105, 0.105, 0.107, 2.],
                                );
                            }
                            for x in [-0.277, 0.277] {
                                for z in [-0.396, 0.396] {
                                    let stem = p + vec3(x, 0., z);
                                    self.tube(stem + Y * 0.478, 0.034, 0.424, IRON);
                                    for h in [0.282, 0.672] {
                                        self.tube(stem + Y * h, 0.041, 0.024, BRASS);
                                    }
                                }
                            }
                            for side in [-1., 1.] {
                                for z in [-0.32, 0.32] {
                                    self.beam(
                                        p + vec3(side * 0.27, 0.12, z),
                                        p + vec3(side * 0.22, 0.26, z),
                                        0.067,
                                        IRON,
                                    );
                                }
                                let lid = p + vec3(side * 0.304, 0.476, 0.);
                                self.block(lid, vec3(0.035, 0.376, 0.57), IRON);
                                self.block(
                                    lid + vec3(side * 0.026, 0., 0.),
                                    vec3(0.025, 0.303, 0.51),
                                    [0.019, 0.023, 0.03, 2.],
                                );
                                for k in -2..=2 {
                                    self.block(
                                        lid + vec3(side * 0.049, k as f32 * 0.044, 0.),
                                        vec3(0.019, 0.012, 0.288),
                                        IRON,
                                    );
                                }
                            }
                            self.block(
                                p + Y * 0.09,
                                vec3(0.98, 0.10, 1.18),
                                [0.25, 0.215, 0.19, 0.],
                            );
                            self.block(p + Y * 0.505, vec3(0.59, 0.60, 0.82), IRON);
                            for h in [0.227, 0.72, 0.817] {
                                self.block(p + Y * h, vec3(0.644, 0.044, 0.89), IRON);
                            }
                            self.block(
                                p + vec3(0., 0.485, -0.43),
                                vec3(0.418, 0.35, 0.047),
                                [0.102, 0.11, 0.12, 2.],
                            );
                            for y in [0.35, 0.62] {
                                self.block(p + vec3(0., y, -0.462), vec3(0.35, 0.016, 0.02), IRON);
                                self.oval(p + vec3(0.139, y, -0.48), Vec3::splat(0.03), BRASS);
                            }
                            self.tube(p + Y * 2.23, 0.101, 2.86, IRON);
                            for h in [0.863, 1.65, 2.47, 3.29] {
                                self.tube(p + Y * h, 0.114, 0.059, IRON);
                            }
                        }
                        _ => {}
                    }
                }
            }
        }
    }
}
