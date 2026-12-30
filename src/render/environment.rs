//! Fixed, embedded daylight panorama. Decode Radiance scanlines to linear
//! RGB9E5 so hardware filtering happens after exponent reconstruction.
use std::io::Read;
use wgpu::{
    util::{DeviceExt, TextureDataOrder},
    *,
};
const DATA: &[u8] = include_bytes!("../../assets/surfaces/drakensberg_solitary_mountain_2k.hdr");
const W: usize = 2048;
const H: usize = 1024;
pub const BYTES: usize = W * H * 4;

fn pack(rgb: [u8; 3], e: u8) -> u32 {
    // RGBE mantissas have eight bits versus nine in the GPU format.
    let exp = (e as i32 - 113).clamp(0, 31);
    let shift = (e as i32 - 112 - exp).clamp(-12, 12);
    let m = |x: u8| (((x as u32) << shift.max(0)) >> (-shift).max(0)).min(511);
    m(rgb[0]) | (m(rgb[1]) << 9) | (m(rgb[2]) << 18) | ((exp as u32) << 27)
}

pub(super) fn decode() -> Vec<u32> {
    let mut data = DATA
        .strip_prefix(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1024 +X 2048\n")
        .expect("fixed Radiance header");
    let mut row = [[0u8; W]; 4];
    let mut pixels = Vec::with_capacity(W * H);
    for _ in 0..H {
        data = data
            .strip_prefix(&[2, 2, 8, 0])
            .expect("2048-wide scanline");
        for channel in &mut row {
            let mut rest = &mut channel[..];
            while !rest.is_empty() {
                let (count, src) = data.split_first().unwrap();
                data = src;
                let n = *count as usize;
                assert!(n != 0);
                if n > 128 {
                    rest[..n - 128].fill(data[0]);
                    data = &data[1..];
                    rest = &mut rest[n - 128..];
                } else {
                    data.read_exact(&mut rest[..n]).unwrap();
                    rest = &mut rest[n..];
                }
            }
        }
        for i in 0..W {
            pixels.push(pack([row[0][i], row[1][i], row[2][i]], row[3][i]));
        }
    }
    assert!(data.is_empty());
    pixels
}

pub fn upload(device: &Device, queue: &Queue) -> TextureView {
    device
        .create_texture_with_data(
            queue,
            &TextureDescriptor {
                label: Some("Daylight environment"),
                size: Extent3d {
                    width: W as u32,
                    height: H as u32,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: TextureDimension::D2,
                format: TextureFormat::Rgb9e5Ufloat,
                usage: TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            },
            TextureDataOrder::LayerMajor,
            bytemuck::cast_slice(&decode()),
        )
        .create_view(&Default::default())
}
#[test]
fn panorama_range_and_dimensions() {
    assert_eq!(
        pack([128, 64, 32], 129),
        256 | (128 << 9) | (64 << 18) | (16 << 27)
    );
    assert_eq!(pack([0; 3], 0), 0);
    let pixels = decode();
    assert_eq!(pixels.len() * 4, BYTES);
    assert!(pixels.iter().any(|p| p >> 27 == 31));
}
