//! Layer 1 is procedural patina. Each scanned material has a color /
//! roughness layer and a tangent normal layer, all with linear mipmaps.
use wgpu::{
    util::{DeviceExt, TextureDataOrder},
    *,
};

const SIZE: usize = 512;
pub const LAYERS: usize = 7;
type Maps = [&'static [u8]; 3];
macro_rules! scan {
    ($name:literal) => {
        [
            include_bytes!(concat!("../../assets/surfaces/", $name, "_diff_1k.jpg")),
            include_bytes!(concat!("../../assets/surfaces/", $name, "_nor_gl_1k.jpg")),
            include_bytes!(concat!("../../assets/surfaces/", $name, "_rough_1k.jpg")),
        ]
    };
}
const MAPS: [Maps; 3] = [
    scan!("wood_table"),
    scan!("dry_ground_rocks"),
    scan!("wood_table_001"),
];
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
fn sample(u: f32, v: f32) -> [f32; 3] {
    let (u, v) = (u.rem_euclid(1.), v.rem_euclid(1.));
    let n = |w, h| noise(u, v, w, h);
    let grit = n(512, 512);
    let cloud = n(5, 5) * 0.48 + n(13, 13) * 0.26 + n(37, 37) * 0.17 + n(81, 81) * 0.09;
    let pits = ((0.43 - cloud) * 8. + (0.48 - grit) * 0.68).clamp(0., 1.);
    [
        0.45 + cloud * 0.39 + 0.17 * grit - 0.38 * pits,
        cloud + 0.17 * grit - 0.4 * pits,
        0.24 + 0.39 * grit + 0.38 * pits,
    ]
}
fn decode(data: &[u8]) -> Vec<u8> {
    let mut decoder = jpeg_decoder::Decoder::new(data);
    let pixels = decoder.decode().expect("embedded surface JPEG");
    let info = decoder.info().unwrap();
    assert_eq!((info.width, info.height), (1024, 1024));
    pixels
}
fn scan_layers([diffuse, normal, roughness]: Maps) -> (Vec<u8>, Vec<u8>) {
    let (d, n, r) = (decode(diffuse), decode(normal), decode(roughness));
    const N: usize = SIZE * 2;
    assert_eq!(d.len(), N * N * 3);
    assert_eq!(n.len(), d.len());
    let stride = r.len() / (N * N);
    assert!(stride == 1 || stride == 3);
    let mut color = Vec::with_capacity(N * N * 4);
    let mut normals = Vec::with_capacity(N * N * 4);
    let linear: [u8; 256] = std::array::from_fn(|i| {
        let x = i as f32 / 255.;
        encode(if x <= 0.04045 {
            x / 12.92
        } else {
            ((x + 0.055) / 1.055).powf(2.4)
        })
    });
    for i in 0..N * N {
        for j in 0..3 {
            color.push(linear[d[3 * i + j] as usize]);
        }
        color.push(r[i * stride]);
        // Normal maps are OpenGL (+Y up). Image rows increase downward.
        normals.extend([n[3 * i], 255 - n[3 * i + 1], n[3 * i + 2], 255]);
    }
    // The CPU source is 1K. Keep the 512 level and coarser in GPU memory.
    let chain = |v| mips(v, N).split_off(N * N * 4);
    (chain(color), chain(normals))
}
fn encode(v: f32) -> u8 {
    (v.clamp(0., 1.) * 255.).round() as u8
}
fn patina(side: usize) -> Vec<u8> {
    let values: Vec<_> = (0..side * side)
        .map(|i| {
            sample(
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
    mips(out, side)
}
fn mips(mut out: Vec<u8>, side: usize) -> Vec<u8> {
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
    let mut normal_planes = Vec::with_capacity(BYTES * 3 / 7);
    for (i, maps) in MAPS.into_iter().enumerate() {
        let (color, normal) = scan_layers(maps);
        bytes.extend(color);
        if i == 0 {
            bytes.extend(patina(SIZE));
        }
        normal_planes.extend(normal);
    }
    bytes.extend(normal_planes);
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
    assert_eq!(sample(0.25, 0.375), sample(1.25, -0.625));
    for maps in MAPS {
        let (color, normals) = scan_layers(maps);
        assert_eq!(color.len(), BYTES / LAYERS);
        assert_eq!(normals.len(), color.len());
        assert!(normals[normals.len() - 2] > 190);
        assert!(color.chunks_exact(4).any(|v| v[0] != v[1] && v[3] > 12));
    }
    {
        let data = patina(32);
        assert_eq!(data.len(), 4 * (1024 + 256 + 64 + 16 + 4 + 1));
        assert_eq!(data, patina(32));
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
