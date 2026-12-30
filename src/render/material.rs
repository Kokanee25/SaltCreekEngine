//! Seamless material tiles. Red holds reflectance variation, green and blue
//! encode surface slopes, alpha controls the width of the specular highlight.
use std::f32::consts::TAU;
use wgpu::{
    util::{DeviceExt, TextureDataOrder},
    *,
};

const SIZE: usize = 512;
const LAYERS: usize = 3;
pub const BYTES: usize = LAYERS * 4 * (SIZE * SIZE * 4 - 1) / 3;

fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}
fn hash(x: u32, y: u32) -> f32 {
    let mut k = x.wrapping_mul(0x9183e13d) ^ y.wrapping_mul(0xd6e8feb9);
    k = (k ^ (k >> 16)).wrapping_mul(0x7feb352d);
    k = (k ^ (k >> 15)).wrapping_mul(0x846ca68b);
    (k ^ (k >> 16)) as f32 / u32::MAX as f32
}
fn noise(u: f32, v: f32, width: u32, height: u32) -> f32 {
    let x = u * width as f32;
    let y = v * height as f32;
    let smooth = |t: f32| t * t * (3. - 2. * t);
    let fx = smooth(x - x.floor());
    let fy = smooth(y - y.floor());
    let p = |a: i32, b: i32| {
        hash(
            (x.floor() as i32 + a).rem_euclid(width as i32) as u32,
            (y.floor() as i32 + b).rem_euclid(height as i32) as u32,
        )
    };
    mix(mix(p(0, 0), p(1, 0), fx), mix(p(0, 1), p(1, 1), fx), fy)
}

// Return linear tone, height and roughness. Sample in periodic coordinates
// so the finite difference at the wrap has the same spacing as the interior.
fn sample(layer: usize, u: f32, v: f32) -> [f32; 3] {
    let (u, v) = (u.rem_euclid(1.), v.rem_euclid(1.));
    let n = |w, h| noise(u, v, w, h);
    let grit = n(512, 512);
    let cloud = n(5, 5) * 0.48 + n(13, 13) * 0.26 + n(37, 37) * 0.17 + n(81, 81) * 0.09;
    if layer == 0 {
        // Saw cut with wandering growth rings, dark latewood and open pores.
        let mut t = v + (n(4, 7) - 0.5) * 0.046 + (n(10, 20) - 0.5) * 0.008;
        let mut heart = 0f32;
        for (x, y, scale) in [(0.28, 0.24, 1.), (0.77, 0.65, 1.5), (0.57, 0.89, 2.2)] {
            let dx = (u - x + 0.5).rem_euclid(1.) - 0.5;
            let dy = (v - y + 0.5).rem_euclid(1.) - 0.5;
            let d = (dx * dx * 382. + dy * dy * 171.) * scale;
            t += dy * 1.75 * (-d).exp();
            heart = heart.max((-d * 7.).exp());
        }
        let phase = t * TAU * 37. + n(3, 23) * 6.;
        let late = (0.5 + 0.5 * phase.sin()).powi(4);
        let fibre = noise(u, t, 21, 380);
        let pore = (noise(u, t, 53, 245) * 1.8 - 1.01).max(0.);
        let streak = noise(u, t, 4, 86);
        let tone = 0.37 + 0.32 * streak + 0.29 * fibre + 0.16 * cloud
            - 0.24 * late
            - 0.4 * pore
            - 0.41 * heart;
        [
            tone,
            0.20 * streak + 0.21 * fibre - 0.16 * late - 0.24 * pore,
            0.7 - 0.39 * tone + 0.23 * grit,
        ]
    } else if layer == 1 {
        // Pitting and oxide, also used as the paint adhesion mask.
        let pits = ((0.43 - cloud) * 8. + (0.48 - grit) * 0.68).clamp(0., 1.);
        [
            0.45 + cloud * 0.39 + 0.17 * grit - 0.38 * pits,
            cloud + 0.17 * grit - 0.4 * pits,
            0.24 + 0.39 * grit + 0.38 * pits,
        ]
    } else {
        let pebble = (n(66, 78) * 2.6 - 1.85).max(0.);
        let soil = cloud * 0.71 + grit * 0.29;
        [
            soil + 0.3 * pebble,
            soil + pebble * 0.47,
            0.56 + 0.41 * soil,
        ]
    }
}
fn encode(v: f32) -> u8 {
    (v.clamp(0., 1.) * 255.).round() as u8
}
fn tile(layer: usize, side: usize) -> Vec<u8> {
    let values: Vec<_> = (0..side * side)
        .map(|i| {
            sample(
                layer,
                (i % side) as f32 / side as f32,
                (i / side) as f32 / side as f32,
            )
        })
        .collect();
    let mut out = Vec::new();
    for i in 0..side * side {
        let (x, y) = (i % side, i / side);
        let h = |a: usize, b: usize| values[(b % side) * side + a % side][1];
        let [tone, _, rough] = values[i];
        let du = h(x + side - 1, y) - h(x + 1, y);
        let dv = h(x, y + side - 1) - h(x, y + 1);
        out.extend([tone, 0.5 + du, 0.5 + dv, rough].map(encode));
    }
    let mut w = side;
    let mut start = 0;
    while w > 1 {
        for y in (0..w).step_by(2) {
            for x in (0..w).step_by(2) {
                for c in 0..4 {
                    let i = start + (y * w + x) * 4 + c;
                    let sum: u16 = [0, 4, 4 * w, 4 * w + 4]
                        .iter()
                        .map(|j| out[i + j] as u16)
                        .sum();
                    out.push(((sum + 2) / 4) as u8);
                }
            }
        }
        start += w * w * 4;
        w /= 2;
    }
    out
}

pub fn upload(device: &Device, queue: &Queue) -> (TextureView, Sampler) {
    let mut bytes = Vec::with_capacity(BYTES);
    for layer in 0..LAYERS {
        bytes.extend(tile(layer, SIZE));
    }
    assert_eq!(bytes.len(), BYTES);
    let tex = device.create_texture_with_data(
        queue,
        &TextureDescriptor {
            label: Some("Timber, patina and soil"),
            size: Extent3d {
                width: SIZE as u32,
                height: SIZE as u32,
                depth_or_array_layers: LAYERS as u32,
            },
            mip_level_count: SIZE.ilog2() + 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: TextureFormat::Rgba8Unorm,
            usage: TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        },
        TextureDataOrder::LayerMajor,
        &bytes,
    );
    let sampler = device.create_sampler(&SamplerDescriptor {
        address_mode_u: AddressMode::Repeat,
        address_mode_v: AddressMode::Repeat,
        mag_filter: FilterMode::Linear,
        min_filter: FilterMode::Linear,
        mipmap_filter: FilterMode::Linear,
        ..Default::default()
    });
    (tex.create_view(&Default::default()), sampler)
}

#[test]
fn periodic_tiles_and_complete_mips() {
    for l in 0..LAYERS {
        assert_eq!(sample(l, 0.25, 0.375), sample(l, 1.25, -0.625));
        let data = tile(l, 32);
        assert_eq!(data.len(), 4 * (1024 + 256 + 64 + 16 + 4 + 1));
        assert_eq!(data, tile(l, 32));
        for channel in 0..4 {
            let (mut low, mut high) = (255, 0);
            for &v in data[channel..4096].iter().step_by(4) {
                low = low.min(v);
                high = high.max(v);
            }
            assert!(high - low > 12);
        }
    }
}
