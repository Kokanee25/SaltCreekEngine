//! Compile the same Occidental scene for the interactive WebGL renderer.
//! Each solid's insertion index is its stable ID for this scene revision.
//! Do not BVH-sort the live scene. Wall surfaces and collision share the ID.
use super::{environment, scene::Scene};
use std::{error::Error, fs, io::Write, path::Path};

pub(crate) fn export(args: &[String]) -> Result<(), Box<dyn Error>> {
    let [spec, path] = args else {
        return Err("live SPEC.json OUT_DIRECTORY".into());
    };
    let spec = serde_json::from_slice(&fs::read(spec)?)?;
    let mut scene = Scene::import_mode(&spec, true)?;
    scene.cottonwoods();
    scene.road();
    let out = Path::new(path);
    fs::create_dir_all(out)?;
    let boards = scene
        .items
        .iter()
        .filter(|i| matches!(i.paint.w, 23. | 24.))
        .count();
    let mut file = fs::File::create(out.join("occidental.bin"))?;
    file.write_all(b"SCL1")?;
    for n in [
        scene.items.len(),
        scene.triangles.len(),
        scene.lights.len(),
        boards,
    ] {
        file.write_all(&(n as u32).to_le_bytes())?;
    }
    // Little endian on the supported desktop build targets. The mesh carries
    // three 16-byte vertices per triangle, including octahedral normals.
    file.write_all(bytemuck::cast_slice(&scene.items))?;
    file.write_all(bytemuck::cast_slice(&scene.triangles))?;
    file.write_all(bytemuck::cast_slice(&scene.lights))?;
    let mut rgb = Vec::with_capacity(2048 * 1024 * 3);
    for p in environment::decode() {
        let scale = 2f32.powi((p >> 27) as i32 - 24);
        for shift in [0, 9, 18] {
            let c = ((p >> shift) & 511) as f32 * scale;
            rgb.push((255. * (c / (0.54 + c)).powf(1. / 2.2)) as u8);
        }
    }
    jpeg_encoder::Encoder::new_file(out.join("sky.jpg"), 87)?.encode(
        &rgb,
        2048,
        1024,
        jpeg_encoder::ColorType::Rgb,
    )?;
    println!(
        "{} live shapes, {boards} wall boards, {} triangles",
        scene.items.len(),
        scene.triangles.len()
    );
    Ok(())
}
