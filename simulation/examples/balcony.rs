//! Emit a compact CSV of measured checkpoints or a self-contained SVG plot.
use saltcreek_sim::western::balcony::*;
use std::fmt::Write;
const TICKS: usize = 1000;

struct Sample {
    left: f64,
    warp: f64,
    foot: f64,
    posts: [f64; 3],
    wall: [f64; 5],
    nails: [usize; 5],
    load: Foot,
}

fn run(
    targets: &saltcreek_sim::western::Building,
    cut: bool,
    weak: bool,
    overload: bool,
) -> Vec<Sample> {
    let mut strength = [1.; 5];
    if weak {
        strength[0] = 0.1;
    }
    let mut r = Rig::new(targets, strength);
    let mut trace = Vec::with_capacity(TICKS);
    for t in 0..TICKS {
        if t == 180 && cut {
            assert!(r.shoot_post(0));
        }
        let mut f = walk(t);
        if overload && t >= WALK_END {
            f.newtons = 2400.;
        }
        assert!(!r.deck.step(&[f]));
        let d = &r.deck;
        if [179, 299, 719, 999].contains(&t) {
            assert!((d.reaction() - d.weight() - f.newtons).abs() < 0.01);
        }
        trace.push(Sample {
            left: d.rail_drop(0.) * 1000.,
            warp: d.warp() * 1000.,
            foot: d.sag(f.x, f.z) * 1000.,
            posts: d.post_n,
            wall: d.wall_n,
            nails: d.lost_nails(),
            load: f,
        });
    }
    trace
}

fn plot(trials: &[(&str, Vec<Sample>)]) {
    let mut svg = String::from(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 632" width="600" height="632" role="img">
<title>Balcony corner movement under an 800 N moving load</title>
<desc>After the left post splits, the corner drops about ten millimetres. A weakened wall connection increases the drop and keeps a permanent set.</desc>
<rect width="600" height="632" fill="#fcfaf4"/>
<g font-family="system-ui,sans-serif" fill="#1c302c">
<text x="32" y="40" font-size="16" letter-spacing="2">SALT CREEK  /  STRUCTURES</text>
<text x="32" y="84" font-size="31" font-weight="700">One post out</text>
<text x="32" y="118" font-size="19">Drop at the left front corner, in mm</text>
"##,
    );
    let x = |t: usize| 72. + t as f64 * 500. / 960.;
    let y = |v: f64| 426. - v * 13.;
    for v in [0, 5, 10, 15, 20] {
        let yy = y(v as f64);
        writeln!(svg,r##"<path d="M72 {yy}H572" stroke="#ccd1c9"/><text x="55" y="{}" text-anchor="end" font-size="18">{v}</text>"##,yy+6.).unwrap();
    }
    for (t, label) in [(180, "Shot"), (360, "Walk"), (540, "Stop"), (720, "Unload")] {
        let xx = x(t);
        writeln!(svg,r##"<path d="M{xx} 155V426" stroke="#919c95" stroke-dasharray="4 5"/><text x="{xx}" y="146" font-size="17" text-anchor="middle">{label}</text>"##).unwrap();
    }
    for t in [0, 240, 480, 720, 960] {
        writeln!(
            svg,
            r#"<text x="{}" y="462" font-size="17" text-anchor="middle">{} s</text>"#,
            x(t),
            t / 60
        )
        .unwrap();
    }
    for (i, (label, color)) in [
        ("Intact", "#394a69"),
        ("Left post split", "#007568"),
        ("Split post + weak wall joint", "#b2401b"),
    ]
    .iter()
    .enumerate()
    {
        let data = &trials[i].1;
        let yy = 504 + i * 43;
        write!(
            svg,
            r#"<path fill="none" stroke="{color}" stroke-width="3.5" d="M"#
        )
        .unwrap();
        for t in (0..=960).step_by(3) {
            write!(svg, "{:.1},{:.1} ", x(t), y(data[t].left)).unwrap();
        }
        writeln!(svg,r#""/><circle cx="43" cy="{yy}" r="7" fill="{color}"/><text x="63" y="{}" font-size="19">{label}</text><text x="570" y="{}" font-size="20" font-weight="700" text-anchor="end" fill="{color}">{:.2} mm</text>"#,yy+6,yy+6,data[719].left).unwrap();
    }
    println!("{svg}<text x=\"570\" y=\"485\" text-anchor=\"end\" font-size=\"13\">BEFORE UNLOADING</text></g></svg>");
}

fn main() {
    let b = post_targets();
    let trials = [
        ("intact", run(&b, false, false, false)),
        ("cut", run(&b, true, false, false)),
        ("weak", run(&b, true, true, false)),
        ("overload", run(&b, true, true, true)),
    ];
    let arg = std::env::args().nth(1);
    if arg.as_deref() == Some("--plot") {
        return plot(&trials);
    }
    println!("case,tick,x_m,load_N,corner_mm,warp_mm,at_load_mm,post_L_N,post_M_N,post_R_N,wall_0_N,wall_1_N,wall_2_N,wall_3_N,wall_4_N,lost_nails_0,lost_nails_1");
    for (name, trace) in trials {
        for (t, s) in trace.iter().enumerate() {
            if arg.as_deref() != Some("--all")
                && ![179, 180, 299, 360, 450, 540, 719, 720, 899, 999].contains(&t)
                && (t == 0 || s.nails == trace[t - 1].nails)
            {
                continue;
            }
            print!(
                "{name},{t},{:.3},{},{:.4},{:.4},{:.4}",
                s.load.x, s.load.newtons, s.left, s.warp, s.foot
            );
            for value in s.posts.iter().chain(&s.wall) {
                print!(",{value:.3}");
            }
            println!(",{},{}", s.nails[0], s.nails[1]);
        }
    }
}
