use super::scene::*;
use glam::{vec3, Quat, Vec3};
use serde_json::Value;
use std::f32::consts::FRAC_PI_4;
const Y: Vec3 = Vec3::Y;

impl Scene {
    pub fn structure(&mut self, s: &Value, live: bool) {
        let floor = num(&s["levels"]["ground"]["top"]);
        let upper = num(&s["levels"]["upper"]["top"]);
        let top = num(&s["levels"]["plate"]);
        let width = num(&s["lot"]["width"]);
        let depth = num(&s["lot"]["depth"]);
        let board = &s["frame"]["floor_board"];
        let gap = num(&board["width"]);
        let thick = num(&board["thick"]);
        for f in list(&s["floors"]) {
            let r = &f["rect"];
            let (x, z, x1, z1) = (num(&r[0]), num(&r[1]), num(&r[2]), num(&r[3]));
            let up = f["level"] == "upper";
            let y = if up { upper } else { floor };
            let n = ((x1 - x) / gap).ceil() as i32;
            let w = (x1 - x) / n as f32;
            for i in 0..n {
                let mut a = z;
                let mut len = 1.2 + ((i * 19) % 33) as f32 * 0.1;
                while a < z1 - 0.001 {
                    let b = (a + len).min(z1);
                    self.block(
                        vec3(x + w * (i as f32 + 0.5), y - thick * 0.5, (a + b) * 0.5),
                        vec3(w - 0.002, thick, b - a),
                        FLOOR,
                    );
                    a = b;
                    len = 4.5;
                }
            }
            self.block(
                vec3((x + x1) * 0.5, y - thick - 0.01, (z + z1) * 0.5),
                vec3(x1 - x, 0.02, z1 - z),
                DARK,
            );
            if up {
                let joist = &s["frame"][f["joist"].as_str().unwrap_or("joist")];
                let mut pos = z + 0.05;
                while pos < z1 {
                    self.block(
                        vec3((x + x1) * 0.5, y - 0.18, pos),
                        vec3(x1 - x, 0.3, num(&joist["section"][0])),
                        OAK,
                    );
                    pos += num(&joist["spacing"]);
                }
            }
        }
        self.block(
            vec3(width * 0.5, floor * 0.5, depth * 0.5),
            vec3(width, floor - 0.06, depth),
            [0.21, 0.16, 0.13, 0.],
        );
        self.block(
            vec3(width * 0.5, top + 0.1, depth * 0.5),
            vec3(width + 0.22, 0.22, depth + 0.2),
            DARK,
        );
        for wall in list(&s["walls"]) {
            let a = point(&wall["line"][0], 0.);
            let b = point(&wall["line"][1], 0.);
            let tangent = (b - a).normalize();
            let along_z = tangent.z.abs() > 0.5;
            let normal = match wall["out"].as_str() {
                Some("-x") => -Vec3::X,
                Some("+x") => Vec3::X,
                Some("-z") => -Vec3::Z,
                _ => Vec3::Z,
            };
            let exterior = wall["out"].is_string();
            let wall_top = if wall["id"] == "front" {
                num(&s["levels"]["false_front"])
            } else {
                top
            };
            let length = a.distance(b);
            let mut curtains = Vec::new();
            let mut piece =
                |center: f32, y: f32, off: f32, width: f32, height: f32, depth: f32, c: Paint| {
                    if width > 0.0001 && height > 0.0001 {
                        self.block(
                            a + tangent * center + Y * y + normal * off,
                            if along_z {
                                vec3(depth, height, width)
                            } else {
                                vec3(width, height, depth)
                            },
                            c,
                        );
                    }
                };
            for (level, base, end) in [("ground", floor, upper), ("upper", upper, wall_top)] {
                if !exterior && wall["level"] != level {
                    continue;
                }
                let mut holes = Vec::new();
                let mut cuts = vec![0., length];
                for o in list(&wall["openings"]) {
                    if exterior && o["level"] != level {
                        continue;
                    }
                    let x = num(&o["at"]);
                    let w = num(&o["width"]);
                    let h = num(&o["height"]);
                    let bottom = base + o["sill"].as_f64().unwrap_or(0.) as f32;
                    let high = bottom + h;
                    let void = o["type"] == "void";
                    holes.push((
                        x - w * 0.5,
                        x + w * 0.5,
                        bottom,
                        if void { end - 0.36 } else { high },
                    ));
                    cuts.extend([x - w * 0.5, x + w * 0.5]);
                    if void {
                        continue;
                    }
                    for side in [-1., 1.] {
                        let offset = side * 0.104;
                        let paint = if side > 0. && exterior { CREAM } else { OAK };
                        for edge in [-1., 1.] {
                            piece(
                                x + edge * (w * 0.5 + 0.042),
                                bottom + h * 0.5,
                                offset,
                                0.095,
                                h + 0.09,
                                0.08,
                                paint,
                            );
                        }
                        piece(x, high + 0.068, offset, w + 0.26, 0.125, 0.105, paint);
                        piece(x, high + 0.15, offset, w + 0.34, 0.042, 0.15, paint);
                        if o["type"] == "window" {
                            piece(x, bottom - 0.03, offset, w + 0.29, 0.085, 0.18, paint);
                            piece(x, bottom - 0.115, offset, w + 0.165, 0.091, 0.107, paint);
                            piece(
                                x,
                                high + 0.018,
                                offset * 1.42,
                                w + 0.218,
                                0.027,
                                0.067,
                                DARK,
                            );
                            for e in [-1., 1.] {
                                piece(
                                    x + e * (w * 0.5 + 0.043),
                                    high + 0.068,
                                    offset * 1.51,
                                    0.096,
                                    0.096,
                                    0.035,
                                    DARK,
                                );
                                piece(
                                    x + e * (w * 0.5 + 0.043),
                                    high + 0.068,
                                    offset * 1.66,
                                    0.066,
                                    0.066,
                                    0.032,
                                    paint,
                                );
                            }
                        }
                    }
                    if o["type"] == "window" {
                        if exterior
                            && level == "ground"
                            && (wall["id"] == "front" || wall["id"] == "side")
                        {
                            // Gathered cloth at each edge with the centre left open.
                            piece(x, high + 0.095, -0.223, w + 0.54, 0.029, 0.029, BRASS);
                            for e in [-1., 1.] {
                                curtains.push((
                                    a + tangent * (x + e * w * 0.5) + Y * bottom,
                                    tangent * e,
                                    h,
                                ));
                                piece(
                                    x + e * (w * 0.5 - 0.01),
                                    bottom + h * 0.38,
                                    -0.23,
                                    0.209,
                                    0.055,
                                    0.089,
                                    BRASS,
                                );
                            }
                        }
                        piece(x, bottom + h * 0.5, 0., w, h, 0.009, PANE);
                        piece(x, bottom + h * 0.5, 0., 0.045, h, 0.092, OAK);
                        piece(x, bottom + h * 0.5, 0., w, 0.055, 0.098, OAK);
                    } else if o["type"] == "door" {
                        piece(x, bottom + h * 0.5, 0., w, h, 0.07, DARK);
                        for dx in [-0.23, 0.23] {
                            for t in [0.26, 0.74] {
                                piece(
                                    x + dx * w,
                                    bottom + t * h,
                                    0.,
                                    0.38 * w,
                                    0.41 * h,
                                    0.093,
                                    OAK,
                                );
                            }
                        }
                        piece(x + w * 0.36, bottom + 0.99, 0., 0.075, 0.075, 0.18, BRASS);
                    }
                }
                cuts.sort_by(f32::total_cmp);
                for pair in cuts.windows(2) {
                    let (l, r) = (pair[0], pair[1]);
                    if r - l < 0.001 {
                        continue;
                    }
                    let x = (l + r) * 0.5;
                    let mut spans = vec![(base, end)];
                    for &(start, stop, low, high) in &holes {
                        if x > start && x < stop {
                            spans = vec![(base, low), (high, end)];
                        }
                    }
                    for (low, high) in spans {
                        if high - low < 0.001 {
                            continue;
                        }
                        let n = ((r - l) / 0.171).ceil() as i32;
                        let w = (r - l) / n as f32;
                        // The offline wall has a backing slab and separate finishes.
                        // In play, one solid owns both faces and the collision shape.
                        if !live {
                            piece(x, (low + high) * 0.5, 0., r - l, high - low, 0.098, DARK);
                        }
                        for k in 0..n {
                            let u = l + (k as f32 + 0.5) * w;
                            if live {
                                let mut paint = if exterior { RED } else { PINE };
                                paint[3] = if exterior { 23. } else { 24. };
                                piece(
                                    u,
                                    (low + high) * 0.5,
                                    0.,
                                    w - 0.0004,
                                    high - low,
                                    if exterior { 0.153 } else { 0.132 },
                                    paint,
                                );
                                continue;
                            }
                            piece(
                                u,
                                (low + high) * 0.5,
                                if exterior { 0.063 } else { 0. },
                                w - 0.002,
                                high - low,
                                if exterior { 0.029 } else { 0.132 },
                                if exterior { RED } else { PINE },
                            );
                            if exterior {
                                let divide = (base + 1.05).clamp(low, high);
                                piece(
                                    u,
                                    (low + divide) * 0.5,
                                    -0.065,
                                    w - 0.002,
                                    divide - low,
                                    0.035,
                                    DARK,
                                );
                                piece(
                                    u,
                                    (high + divide) * 0.5,
                                    -0.062,
                                    w - 0.002,
                                    high - divide,
                                    0.029,
                                    [0.67, 0.531, 0.365, 11.],
                                );
                            }
                        }
                        if live {
                            continue;
                        }
                        for (height, th) in
                            [(base + 0.1, 0.19), (base + 1.05, 0.082), (end - 0.12, 0.21)]
                        {
                            if height >= low && height <= high {
                                piece(x, height, -0.096, r - l, th, 0.07, OAK);
                            }
                        }
                    }
                }
            }
            for (base, axis, height) in curtains {
                self.curtain(base, axis, normal, height);
            }
        }
        let corners = &s["corner"];
        let a = point(&corners["from"], floor);
        let b = point(&corners["to"], floor);
        let door = &corners["door"];
        let h = num(&door["height"]);
        let w = num(&door["width"]);
        let rot = Quat::from_rotation_y(-FRAC_PI_4);
        let center = (a + b) * 0.5;
        let dx = (b - a).normalize();
        for side in [-1., 1.] {
            let d = (a.distance(b) - w) * 0.5;
            self.add(
                center + dx * side * (w + d) * 0.5 + Y * (upper - floor) * 0.5,
                vec3(d, upper - floor, 0.15),
                rot,
                0.,
                RED,
            );
            self.add(
                center + dx * side * w * 0.5 + Y * h * 0.5,
                vec3(0.16, h, 0.26),
                rot,
                0.,
                OAK,
            );
            let open = rot * Quat::from_rotation_y(side * 1.0);
            let leaf = center + dx * side * w * 0.5 - open * Vec3::X * side * w * 0.24 + Y * 1.17;
            self.add(leaf, vec3(w * 0.48, 1.17, 0.065), open, 0., OAK);
            for i in 0..10 {
                self.add(
                    leaf + Y * (i as f32 * 0.062 - 0.18),
                    vec3(w * 0.38, 0.045, 0.09),
                    open,
                    0.,
                    DARK,
                );
            }
        }
        self.add(
            center + Y * ((upper - floor + h) * 0.5),
            vec3(w, upper - floor - h, 0.18),
            rot,
            0.,
            DARK,
        );
        self.add(
            center + Y * (h + 0.25),
            vec3(w - 0.08, 0.34, 0.21),
            rot,
            0.,
            CREAM,
        );
        self.tube(
            point(&corners["column"]["at"], (upper + floor) * 0.5),
            0.115,
            upper - floor,
            IRON,
        );
        for p in list(&s["posts"]["free"]) {
            let v = point(p, floor);
            self.block(
                v + Y * (upper - floor) * 0.5,
                vec3(0.2, upper - floor, 0.2),
                OAK,
            );
            for (y, w, h) in [
                (0.15, 0.27, 0.3),
                (0.34, 0.29, 0.055),
                (3.21, 0.26, 0.085),
                (3.31, 0.3, 0.105),
            ] {
                self.block(v + Y * y, vec3(w, h, w), DARK);
            }
            if v.z < 13.3 && v.x < 8. {
                for d in [-Vec3::Z, Vec3::Z] {
                    self.beam(v + Y * 2.78, v + Y * 3.43 + d * 0.68, 0.105, OAK);
                }
            }
        }
        for beam in list(&s["beams"]) {
            let a = point(&beam["from"], upper - 0.462);
            let b = point(&beam["to"], upper - 0.462);
            self.block(
                (a + b) * 0.5,
                (b - a).abs() + vec3(0.245, 0.30, 0.245),
                DARK,
            );
        }
        for r in list(&s["galleries"]["rails"]) {
            self.rail(
                point(&r[0], upper),
                point(&r[1], upper),
                num(&s["galleries"]["height"]),
            );
        }
        for st in list(&s["stairs"]) {
            let head = point(&st["head"], if st["to"] == "upper" { upper } else { floor });
            let n = num(&st["risers"]) as i32;
            let w = num(&st["width"]);
            let d = num(&st["going"]);
            let sign = if st["dir"] == "+z" { 1. } else { -1. };
            let rise = (head.y - if st["from"] == "ground" { floor } else { 0. }) / n as f32;
            let step = vec3(0., rise, d * sign);
            let foot = head - step * (n - 1) as f32;
            for i in 0..n - 1 {
                let p = foot + step * i as f32 + Vec3::X * w * 0.5;
                self.block(
                    p + vec3(0., -0.026, d * sign * 0.5),
                    vec3(w + 0.03, 0.052, d + 0.026),
                    OAK,
                );
                self.block(p - Y * rise * 0.54, vec3(w, rise, 0.036), DARK);
            }
            for dx in [0., w] {
                self.line(
                    foot + vec3(dx, -0.15, 0.),
                    head + vec3(dx, -0.15, 0.),
                    0.086,
                    0.26,
                    DARK,
                    false,
                );
            }
            if st["rail"].is_string() {
                self.rail(foot, head, 0.93);
            }
        }
        let balcony = &s["balconies"][0];
        for r in list(&balcony["rails"]) {
            self.rail(point(&r[0], upper), point(&r[1], upper), 0.92);
        }
        for p in list(&balcony["posts"]) {
            self.block(point(p, floor * 0.5), vec3(0.21, floor, 0.21), DARK);
            let shank = point(p, upper - 0.94);
            let axis = if num(&p[1]) < -1. { Vec3::X } else { Vec3::Z };
            for side in [-1., 1.] {
                let brace = shank + axis * side * 0.58;
                if brace.x > 0. && brace.x < 15.2 && brace.z < 13.38 {
                    let curve = |i: i32| {
                        let t = (i as f32 / 8.) * std::f32::consts::FRAC_PI_2;
                        shank + axis * side * (0.85 - 0.78 * t.cos()) + Y * (0.81 * t.sin() - 0.219)
                    };
                    for j in 0..8 {
                        self.beam(curve(j), curve(j + 1), 0.078, CREAM);
                    }
                    for j in [2, 4, 6] {
                        let a = curve(j);
                        self.tube(
                            a.with_y((a.y + upper - 0.25) * 0.5),
                            0.021,
                            upper - 0.25 - a.y,
                            RED,
                        );
                    }
                }
            }
            let v = point(p, (upper + floor) * 0.5);
            self.tube(v, 0.104, upper - floor, CREAM);
            for (h, r, t, c) in [
                (1.02, 0.174, 0.146, DARK),
                (1.37, 0.154, 0.092, CREAM),
                (1.479, 0.135, 0.056, RED),
                (1.585, 0.126, 0.04, OAK),
                (3.861, 0.139, 0.053, OAK),
                (3.98, 0.155, 0.123, CREAM),
                (4.13, 0.183, 0.071, RED),
            ] {
                self.tube(point(p, h), r, t, c);
            }
            for h in [1.453, 3.82] {
                self.oval(point(p, h), vec3(0.249, 0.41, 0.249), CREAM);
            }
            for h in [1.18, 4.26] {
                self.block(point(p, h), vec3(0.255, 0.25, 0.255), OAK);
            }
        }
        for deck in list(&balcony["decks"]) {
            let r = &deck["rect"];
            let center = vec3(
                (num(&r[0]) + num(&r[2])) * 0.5,
                0.,
                (num(&r[1]) + num(&r[3])) * 0.5,
            );
            let size = vec3(num(&r[2]) - num(&r[0]), 0.155, num(&r[3]) - num(&r[1]));
            self.block(center + Y * (upper - 0.08), size, PINE);
        }
        let walk = &s["lot"]["side_walk"];
        let reach = num(&walk["depth"]);
        let length = num(&walk["length"]);
        for (a, along, across, run) in [
            (Vec3::ZERO, Vec3::X, -Vec3::Z, width + reach),
            (Vec3::X * width, Vec3::Z, Vec3::X, length),
        ] {
            let count = (run / 0.18).ceil() as i32;
            let spacing = run / count as f32;
            for i in 0..count {
                self.block(
                    a + along * ((i as f32 + 0.5) * spacing)
                        + across * reach * 0.5
                        + Y * (floor - 0.035),
                    along * (spacing - 0.003) + across.abs() * reach + Y * 0.07,
                    FLOOR,
                );
                if i % 10 == 0 {
                    self.block(
                        a + along * (i as f32 * spacing + 0.08)
                            + across * (reach - 0.19)
                            + Y * (floor * 0.5),
                        vec3(0.16, floor, 0.16),
                        DARK,
                    );
                }
            }
            for i in 0..3 {
                self.block(
                    a + along * run * 0.5
                        + across * (reach - 0.1)
                        + Y * (floor - 0.16 - i as f32 * 0.182),
                    along * run + across.abs() * 0.12 + Y * 0.176,
                    OAK,
                );
            }
        }
        for (lip, along, out, w) in [
            (vec3(width - 0.3, 0., -reach), Vec3::X, -Vec3::Z, 2.48),
            (
                vec3(width + reach, 0., num(&walk["steps"][0][0])),
                Vec3::Z,
                Vec3::X,
                num(&walk["steps"][0][1]),
            ),
        ] {
            for i in 0..5 {
                let c = lip + out * (i as f32 + 0.5) * 0.29 + Y * (floor * (5 - i) as f32 / 6.);
                self.block(c - Y * 0.04, along * w + out.abs() * 0.31 + Y * 0.08, PINE);
                self.block(
                    c - Y * 0.11 + out * 0.12,
                    along * w + out.abs() * 0.04 + Y * 0.13,
                    OAK,
                );
            }
            for side in [-1., 1.] {
                let p = lip + along * (w * 0.5 - 0.083) * side;
                self.beam(p + Y * 0.75, p + out * 1.46, 0.185, DARK);
            }
        }
        for b in list(&balcony["beams"]) {
            self.beam(
                point(&b[0], upper - 0.25),
                point(&b[1], upper - 0.25),
                0.21,
                OAK,
            );
        }
        for (y, h, z) in [
            (4.9, 0.26, 0.16),
            (7.55, 0.16, 0.16),
            (9.87, 0.16, 0.22),
            (10.22, 0.27, 0.29),
            (10.5, 0.16, 0.38),
        ] {
            self.block(
                vec3(width * 0.5, y, -z * 0.5),
                vec3(width + z, h, z + 0.13),
                CREAM,
            );
        }
        for i in 0..23 {
            self.block(
                vec3(0.25 + i as f32 * 0.56, 10., -0.21),
                vec3(0.16, 0.36, 0.25),
                DARK,
            );
        }
        for x in [0.19, 2.753, width - 2.753, width - 0.19] {
            let p = vec3(x, 8.698, -0.135);
            self.block(p, vec3(0.257, 2.236, 0.144), DARK);
            self.block(p - Vec3::Z * 0.068, vec3(0.163, 2.01, 0.088), RED);
            for y in [-1., 1.] {
                self.block(p + Y * y, vec3(0.425, 0.149, 0.258), CREAM);
            }
        }
        for x in [1.45, width - 1.45] {
            let center = vec3(x, 8.676, -0.153);
            self.add(
                center,
                vec3(0.891, 0.891, 0.116),
                Quat::from_rotation_z(FRAC_PI_4),
                0.,
                DARK,
            );
            for k in 0..8 {
                let q = Quat::from_rotation_z(k as f32 * FRAC_PI_4);
                self.add(
                    center + q * vec3(0., 0.235, -0.065),
                    vec3(0.11, 0.417, 0.057),
                    q,
                    2.,
                    CREAM,
                );
            }
            self.oval(center - Vec3::Z * 0.104, vec3(0.24, 0.24, 0.127), BRASS);
        }
        self.sign(&s["front"], width * 0.5);
        // Set dressing for the otherwise empty front lot, clear of the stairs.
        for x in [1.4, 4.3, 7.2] {
            let base = vec3(x, 0., -3.75);
            self.tube(base + Y * 0.6, 0.087, 1.25, OAK);
            for y in [0.947, 1.14] {
                self.tube(base + Y * y, 0.092, 0.044, IRON);
            }
        }
        self.line(
            vec3(1.1, 1.07, -3.876),
            vec3(7.5, 1.07, -3.876),
            0.144,
            0.144,
            OAK,
            true,
        );
        // Turned staves and iron hoops, with separate end grain on the lid.
        for p in [
            vec3(1.12, floor, -1.02),
            vec3(1.9, floor, -0.68),
            vec3(13.48, floor, 1.92),
        ] {
            for i in 0..20 {
                let q = Quat::from_rotation_y(i as f32 * std::f32::consts::TAU / 20.);
                for (y, tilt) in [(0.227, 0.135), (0.677, -0.135)] {
                    self.add(
                        p + q * vec3(0.304, y, 0.),
                        vec3(0.051, 0.458, 0.106),
                        q * Quat::from_rotation_z(-tilt),
                        0.,
                        OAK,
                    );
                }
            }
            for y in [0.04f32, 0.21, 0.411, 0.49, 0.69, 0.86] {
                self.tube(p + Y * y, 0.372 - (y - 0.45).abs() * 0.135, 0.037, IRON);
            }
            self.tube(p + Y * 0.876, 0.295, 0.03, PINE);
            self.tube(p + vec3(0.14, 0.894, 0.), 0.038, 0.012, DARK);
        }
        // Slatted bench against the front wall.
        let seat = vec3(6., floor, -0.594);
        for x in [-0.837, 0.837] {
            for z in [-0.165, 0.165] {
                self.block(seat + vec3(x, 0.224, z), vec3(0.111, 0.448, 0.102), DARK);
            }
            self.beam(
                seat + vec3(x, 0.42, 0.174),
                seat + vec3(x, 1.014, 0.274),
                0.079,
                DARK,
            );
        }
        for j in 0..4 {
            let t = j as f32;
            self.block(
                seat + vec3(0., 0.456, -0.192 + t * 0.122),
                vec3(1.981, 0.051, 0.114),
                PINE,
            );
            self.block(
                seat + vec3(0., 0.614 + t * 0.113, 0.158 + t * 0.021),
                vec3(1.97, 0.098, 0.04),
                OAK,
            );
        }
        let mut state = 24601u32;
        let mut rand = || {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            (state >> 8) as f32 / 16777216.
        };
        // Break up the bare horizon with loose stands of valley scrub.
        for i in 0..252 {
            let p = if i < 160 {
                vec3(rand() * 92. - 56., -0.02, 24. + rand() * 38.)
            } else {
                vec3(-6. - rand() * 33., -0.02, -1.1 + rand() * 38.)
            };
            let size = 0.23 + rand().powi(3) * 1.07;
            for _ in 0..6 {
                let offset = vec3(rand() - 0.5, rand() * 0.29 + 0.12, rand() - 0.5) * size;
                let color = [
                    0.077 + rand() * 0.097,
                    0.083 + rand() * 0.073,
                    0.033 + rand() * 0.033,
                    18.,
                ];
                self.oval(p + offset, vec3(0.49, 0.61, 0.51) * size, color);
            }
        }
        for i in 0..178 {
            let base = if i < 58 {
                vec3(-2. + rand() * 10., -0.037, -2.45 - rand() * 1.68)
            } else {
                vec3(15.1 + rand() * 4.3, -0.037, rand() * 22.)
            };
            let size = 0.062 + rand() * 0.255;
            for _ in 0..9 {
                let tip = vec3(rand() - 0.5, rand() * 0.93 + 0.36, rand() - 0.5) * size;
                let straw = [0.24 + rand() * 0.205, 0.16 + rand() * 0.112, 0.043, 0.];
                self.beam(base + tip * vec3(0.34, 0., 0.34), base + tip, 0.013, straw);
            }
        }
        // Keep this first section in the original slot so the material
        // seeds of furniture created after the ground remain stable.
        self.dirt_lot(-210., 210., super::terrain::NEAR, 210.);
    }
    // Hand-lettered strokes in the two lines specified by the building's sign board.
    fn sign(&mut self, s: &Value, x: f32) {
        let w = num(&s["sign_width"]);
        let y = num(&s["sign_from"]) + 0.8;
        self.block(vec3(x, y, -0.15), vec3(w + 0.54, 1.63, 0.19), DARK);
        for side in [-1., 1.] {
            self.block(
                vec3(x, y + side * 0.762, -0.252),
                vec3(w + 0.48, 0.035, 0.02),
                BRASS,
            );
            self.block(
                vec3(x + side * (w * 0.5 + 0.22), y, -0.252),
                vec3(0.035, 1.55, 0.02),
                BRASS,
            );
        }
        let words = s["sign"].as_str().unwrap();
        let (small, big) = words.rsplit_once(' ').unwrap();
        for (txt, center, h, advance) in [
            (small, y + 0.415, 0.33, 0.29),
            (big, y - 0.205, 0.66, w / big.len() as f32),
        ] {
            for (i, c) in txt.chars().enumerate() {
                // Paths use a 3 by 5 grid with the origin at upper left.
                let path = match c {
                    'T' => "02 1D",
                    'H' => "0C 2E 68",
                    'E' => "20CE 68",
                    'N' => "C0E2",
                    'W' => "0C7E2",
                    'O' => "01258BEDC9630",
                    'C' => "210369CDE",
                    'I' => "02 1D CE",
                    'D' => "0C CDB8510",
                    'A' => "C1E 68",
                    'L' => "0CE",
                    _ => "",
                };
                let pos = |ch: char| {
                    let j = ch.to_digit(16).unwrap();
                    vec3(
                        x - (i as f32 - (txt.len() - 1) as f32 * 0.5 + (j % 3) as f32 * 0.32
                            - 0.32)
                            * advance,
                        center + h * (0.5 - (j / 3) as f32 * 0.25),
                        -0.269,
                    )
                };
                for line in path.split(' ') {
                    let chars: Vec<_> = line.chars().collect();
                    for pair in chars.windows(2) {
                        self.line(
                            pos(pair[0]),
                            pos(pair[1]),
                            h * 0.105,
                            h * 0.105,
                            [0.98, 0.68, 0.28, 0.],
                            true,
                        );
                    }
                }
            }
        }
    }
}
