use super::{scene::*, Shot};
use glam::Vec3;
use std::error::Error;
use wgpu::{util::DeviceExt, *};

// XYZ lattice dimensions. One RGB constant, three first moments and validity
// are packed into four 16-byte vectors per location.
pub const GRID: [u32; 3] = [22, 12, 23];
// Two disjoint banks. Propagation reads only the completed first bank.
pub const PROBE_BYTES: u64 = 2 * (GRID[0] * GRID[1] * GRID[2]) as u64 * 64;

#[test]
fn shader_grid_matches_host_allocation() {
    let [x, y, z] = GRID;
    let shader = include_str!("trace.wgsl");
    assert!(shader.contains(&format!("const dims=vec3u({x},{y},{z});")));
    assert_eq!(
        PROBE_BYTES,
        2 * u64::from(x * y * z) * 4 * std::mem::size_of::<glam::Vec4>() as u64
    );
}

// The GPU owns immutable scene buffers across all cameras. Small dispatches
// bound the duration of each command on slower integrated graphics devices.
pub(super) struct Gpu {
    device: Device,
    queue: Queue,
    pipeline: ComputePipeline,
    group: BindGroup,
    transport: [(ComputePipeline, BindGroup); 2],
    frame: Buffer,
    stage: Buffer,
    params: Buffer,
    w: u32,
    h: u32,
    pub adapter: String,
}
impl Gpu {
    pub fn new(scene: &Scene, nodes: &[Node], w: u32, h: u32) -> Result<Self, Box<dyn Error>> {
        let instance = Instance::new(&InstanceDescriptor {
            backends: Backends::VULKAN,
            ..Default::default()
        });
        let ad = pollster::block_on(instance.request_adapter(&RequestAdapterOptions {
            power_preference: PowerPreference::HighPerformance,
            ..Default::default()
        }))
        .ok_or("Vulkan device required. Mesa software Vulkan also works.")?;
        let adapter = ad.get_info().name;
        eprintln!("Vulkan on {adapter}");
        let (device, queue) =
            pollster::block_on(ad.request_device(&DeviceDescriptor::default(), None))?;
        let readonly = |contents: &[u8]| {
            device.create_buffer_init(&util::BufferInitDescriptor {
                label: None,
                contents,
                usage: BufferUsages::STORAGE,
            })
        };
        let solids = readonly(bytemuck::cast_slice(&scene.items));
        let index = readonly(bytemuck::cast_slice(nodes));
        let lamps = readonly(bytemuck::cast_slice(&scene.lights));
        let create = |size, usage| {
            device.create_buffer(&BufferDescriptor {
                label: None,
                size,
                usage,
                mapped_at_creation: false,
            })
        };
        let n = (w * h * 4) as u64;
        let frame = create(n, BufferUsages::STORAGE | BufferUsages::COPY_SRC);
        let stage = create(n, BufferUsages::COPY_DST | BufferUsages::MAP_READ);
        let params = create(80, BufferUsages::UNIFORM | BufferUsages::COPY_DST);
        let probes = create(PROBE_BYTES, BufferUsages::STORAGE);
        device.push_error_scope(ErrorFilter::Validation);
        let module = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("Occidental"),
            source: ShaderSource::Wgsl(include_str!("trace.wgsl").into()),
        });
        if let Some(err) = pollster::block_on(device.pop_error_scope()) {
            return Err(err.into());
        }
        let pipeline = device.create_compute_pipeline(&ComputePipelineDescriptor {
            label: None,
            layout: None,
            module: &module,
            entry_point: Some("main"),
            compilation_options: Default::default(),
            cache: None,
        });
        let triangles = readonly(bytemuck::cast_slice(&scene.triangles));
        let mut entries: Vec<_> = [&solids, &index, &lamps, &frame, &params, &probes]
            .iter()
            .enumerate()
            .map(|(n, buf)| BindGroupEntry {
                binding: n as u32,
                resource: buf.as_entire_binding(),
            })
            .collect();
        let (tiles, sampler) = super::material::upload(&device, &queue);
        entries.push(BindGroupEntry {
            binding: 8,
            resource: triangles.as_entire_binding(),
        });
        let mut shaded = entries.clone();
        shaded.push(BindGroupEntry {
            binding: 6,
            resource: BindingResource::TextureView(&tiles),
        });
        shaded.push(BindGroupEntry {
            binding: 7,
            resource: BindingResource::Sampler(&sampler),
        });
        let environment = super::environment::upload(&device, &queue);
        shaded.push(BindGroupEntry {
            binding: 9,
            resource: BindingResource::TextureView(&environment),
        });
        let group = device.create_bind_group(&BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &shaded,
        });
        let bake_entries: Vec<_> = shaded
            .into_iter()
            .filter(|e| e.binding != 3 && e.binding != 6)
            .collect();
        let transport = ["bake", "propagate"].map(|entry| {
            let pipeline = device.create_compute_pipeline(&ComputePipelineDescriptor {
                label: Some(entry),
                layout: None,
                module: &module,
                entry_point: Some(entry),
                compilation_options: Default::default(),
                cache: None,
            });
            let group = device.create_bind_group(&BindGroupDescriptor {
                label: Some(entry),
                layout: &pipeline.get_bind_group_layout(0),
                entries: &bake_entries,
            });
            (pipeline, group)
        });
        Ok(Self {
            device,
            queue,
            pipeline,
            group,
            transport,
            frame,
            stage,
            params,
            w,
            h,
            adapter,
        })
    }
    pub fn draw(&self, shot: &Shot, spp: u32, bounces: u32) -> Result<Vec<u8>, Box<dyn Error>> {
        let dir = (shot.focus - shot.eye).normalize();
        let right = dir.cross(Vec3::Y).normalize();
        let up = right.cross(dir);
        let (w, h) = (self.w, self.h);
        let rows = (16384 / (w * spp)).clamp(1, 8) * 8;
        for offset in (0..h).step_by(rows as usize) {
            let uniforms = [
                shot.eye.extend((shot.fov.to_radians() * 0.5).tan()),
                dir.extend(w as f32),
                right.extend(h as f32),
                up.extend(shot.mode as f32),
                glam::vec4(
                    spp as f32,
                    offset as f32,
                    bounces as f32,
                    shot.focus_distance(),
                ),
            ];
            self.queue
                .write_buffer(&self.params, 0, bytemuck::cast_slice(&uniforms));
            let mut commands = self.device.create_command_encoder(&Default::default());
            if offset == 0 {
                for (pipeline, group) in &self.transport[..bounces as usize] {
                    let mut pass = commands.begin_compute_pass(&Default::default());
                    pass.set_pipeline(pipeline);
                    pass.set_bind_group(0, group, &[]);
                    pass.dispatch_workgroups(GRID[0], GRID[1], GRID[2]);
                }
            }
            {
                let mut pass = commands.begin_compute_pass(&Default::default());
                pass.set_pipeline(&self.pipeline);
                pass.set_bind_group(0, &self.group, &[]);
                pass.dispatch_workgroups(w.div_ceil(8), rows.min(h - offset).div_ceil(8), 1);
            }
            if offset + rows >= h {
                commands.copy_buffer_to_buffer(&self.frame, 0, &self.stage, 0, self.stage.size());
            }
            self.queue.submit([commands.finish()]);
        }
        let read = self.stage.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        read.map_async(MapMode::Read, move |result| {
            let _ = tx.send(result);
        });
        self.device.poll(Maintain::Wait);
        rx.recv()??;
        let mut rgb = Vec::with_capacity((w * h * 3) as usize);
        for pixel in read.get_mapped_range().chunks_exact(4) {
            rgb.extend_from_slice(&pixel[..3]);
        }
        self.stage.unmap();
        Ok(rgb)
    }
}
