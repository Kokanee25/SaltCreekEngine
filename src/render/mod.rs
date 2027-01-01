//! Offline Vulkan renderer. Coordinates are metres, +Y up, +Z into the lot.
mod building;
pub(crate) mod calibration;
mod environment;
mod gpu;
pub(crate) mod live;
mod material;
mod mesh;
mod props;
mod scene;
mod terrain;
mod vegetation;
use glam::{vec3, Vec3};
use scene::Scene;
use serde_json::{json, Value};
use std::{fs, path::Path, time::Instant};

struct Shot {
    name: &'static str,
    eye: Vec3,
    focus: Vec3,
    fov: f32,
    mode: u32,
}
impl Shot {
    fn focus_distance(&self) -> f32 {
        if self.name == "counter" {
            self.eye.distance(self.focus)
        } else {
            0.
        }
    }
}
const SHOTS: &[Shot] = &[
    Shot {
        name: "saloon",
        eye: vec3(9.9, 2.52, 3.0),
        focus: vec3(2.55, 2.4, 9.6),
        fov: 63.,
        mode: 0,
    },
    Shot {
        name: "last-light",
        eye: vec3(7.85, 2.55, 8.65),
        focus: vec3(11.4, 2.05, 5.70),
        fov: 73.,
        mode: 1,
    },
    Shot {
        name: "lamplight",
        eye: vec3(4.6, 2.55, 4.2),
        focus: vec3(1.0, 1.9, 9.),
        fov: 66.,
        mode: 2,
    },
    Shot {
        name: "street",
        eye: vec3(20.8, 3.2, -17.3),
        focus: vec3(6.6, 5.06, 2.1),
        fov: 42.,
        mode: 3,
    },
    Shot {
        name: "gallery",
        eye: vec3(7.62, 6.42, 11.7),
        focus: vec3(8.4, 1.78, 5.2),
        fov: 62.,
        mode: 1,
    },
    Shot {
        name: "counter",
        eye: vec3(3.28, 2.39, 4.42),
        focus: vec3(2.47, 2.208, 5.25),
        fov: 34.,
        mode: 2,
    },
    Shot {
        name: "road",
        eye: vec3(19.35, 0.62, -8.08),
        focus: vec3(7., 2.25, -4.15),
        fov: 58.,
        mode: 3,
    },
];

pub fn run(args: &[String]) -> Result<(), Box<dyn std::error::Error>> {
    let (args, bounces) = match args.last().map(String::as_str) {
        Some("--direct") => (&args[..args.len() - 1], 0),
        Some("--single") => (&args[..args.len() - 1], 1),
        _ => (args, 2),
    };
    if !(2..=5).contains(&args.len()) {
        return Err(
            "render SPEC.json OUT [WIDTH] [SAMPLES] [saloon|last-light|lamplight|street|gallery|counter|road] [--direct|--single]"
                .into(),
        );
    }
    let out = Path::new(&args[1]);
    let w: u32 = args.get(2).map_or("1280", String::as_str).parse()?;
    let spp: u32 = args.get(3).map_or("8", String::as_str).parse()?;
    if !(160..=2560).contains(&w) || !(1..=32).contains(&spp) {
        return Err("Width 160..2560 and samples 1..32 required".into());
    }
    let h = (w * 9 + 8) / 16;
    let start = Instant::now();
    let spec: Value = serde_json::from_slice(&fs::read(&args[0])?)?;
    let mut scene = Scene::import(&spec)?;
    let start_trees = scene.items.len();
    scene.cottonwoods();
    let grove = scene.items.len() - start_trees;
    let old_faces = scene.triangles.len();
    scene.road();
    let road_faces = scene.triangles.len() - old_faces;
    let count = scene.items.len();
    let bvh = scene.build();
    let setup = start.elapsed().as_millis();
    let bytes = std::mem::size_of_val(&scene.items[..])
        + std::mem::size_of_val(&bvh[..])
        + std::mem::size_of_val(&scene.triangles[..])
        + std::mem::size_of_val(&scene.lights[..]);
    eprintln!(
        "Loaded {count} primitives, {} nodes, {} lights, {bytes} scene buffer bytes",
        bvh.len(),
        scene.lights.len()
    );
    if args.len() == 5 && !SHOTS.iter().any(|s| s.name == args[4]) {
        return Err("Unknown camera".into());
    }
    fs::create_dir_all(out)?;
    let gpu = gpu::Gpu::new(&scene, &bvh, w, h)?;
    let mut shots = Vec::new();
    for shot in SHOTS {
        if args.len() == 5 && shot.name != args[4] {
            continue;
        }
        let start = Instant::now();
        let active = if shot.mode == 3 { 0 } else { bounces };
        let samples = if shot.focus_distance() > 0. {
            (spp * 2).min(32)
        } else {
            spp
        };
        let raw = gpu.draw(shot, samples, active)?;
        let ms = start.elapsed().as_millis();
        let rgb = filter(&raw, w as usize, h as usize);
        let spread = rgb.iter().copied().max().unwrap() - rgb.iter().copied().min().unwrap();
        if spread < 32 {
            return Err("Empty render".into());
        }
        let filename = format!("{}.jpg", shot.name);
        jpeg_encoder::Encoder::new_file(out.join(&filename), 91)?.encode(
            &rgb,
            w as u16,
            h as u16,
            jpeg_encoder::ColorType::Rgb,
        )?;
        eprintln!("{filename} {ms} ms");
        shots.push(json!({"image":filename,"render_readback_ms":ms,"eye":shot.eye.to_array(),"focus":shot.focus.to_array(),"vertical_fov":shot.fov,"lens_focus_m":shot.focus_distance(),"samples":samples,"diffuse_bounce":active>0,"bounce_count":active}));
    }
    let report = json!({"building":spec["id"],"renderer":"SaltCreekEngine Vulkan","adapter":gpu.adapter,
 "dimensions":[w,h],"samples_per_pixel":spp,"primitives":count,"grove_primitives":grove,"road_triangles":road_faces,"bvh_nodes":bvh.len(),"light_count":scene.lights.len(),
 "triangle_count":scene.triangles.len(),"triangle_bytes":std::mem::size_of_val(&scene.triangles[..]),
 "environment_bytes":environment::BYTES,"material_layers":material::LAYERS,"material_texture_bytes":material::BYTES,"probe_grid":gpu::GRID,"probe_buffer_bytes":gpu::PROBE_BYTES,
 "scene_buffer_bytes":bytes,"import_and_bvh_ms":setup,"shots":shots});
    fs::write(
        out.join("native.json"),
        serde_json::to_string_pretty(&report)?,
    )?;
    Ok(())
}

// Reject outlying colours at edges while averaging noisy visibility samples
// within a surface. This runs after readback and before JPEG quantization.
fn filter(rgb: &[u8], w: usize, h: usize) -> Vec<u8> {
    let mut dst = rgb.to_vec();
    let get = |i: usize| vec3(rgb[i] as f32, rgb[i + 1] as f32, rgb[i + 2] as f32);
    for y in 1..h - 1 {
        for x in 1..w - 1 {
            let i = (y * w + x) * 3;
            let center = get(i);
            let mut total = center;
            let mut mass = 1.;
            for row in y - 1..=y + 1 {
                for col in x - 1..=x + 1 {
                    let tap = get((row * w + col) * 3);
                    let diff = (tap - center).length_squared() / 1300.;
                    let weight = 1. / (1. + diff * diff);
                    total += tap * weight;
                    mass += weight;
                }
            }
            let value = (total / mass).round();
            for c in 0..3 {
                dst[i + c] = value[c] as u8;
            }
        }
    }
    dst
}

#[test]
fn filter_respects_contrast() {
    let mut rgb = vec![32; 75];
    rgb[36..39].fill(255);
    let result = filter(&rgb, 5, 5);
    assert_eq!(result, rgb);
}
