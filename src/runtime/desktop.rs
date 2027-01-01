//! Event-driven window host. No graphics surface is created at this stage.
use super::*;
use std::time::Instant;
use winit::{
    application::ApplicationHandler,
    dpi::LogicalSize,
    event::{ElementState, MouseButton, WindowEvent},
    event_loop::{ActiveEventLoop, ControlFlow, EventLoop},
    keyboard::{KeyCode, PhysicalKey},
    window::{Window, WindowId},
};

pub(super) fn run(scene: &Building, smoke: bool) -> Result<(), String> {
    let events = EventLoop::new().map_err(|e| e.to_string())?;
    let mut app = Desktop {
        game: range::session(scene),
        window: None,
        last: Instant::now(),
        smoke,
        focused: false,
        minimized: false,
        manual_pause: false,
        error: None,
    };
    if !smoke {
        println!("Synthetic range | No 3D yet. Read position and hits in the window title.");
        println!(
            "WASD move | arrows aim | Space or left click shoot | P pause | R reset | Esc exit"
        );
    }
    events.run_app(&mut app).map_err(|e| e.to_string())?;
    if let Some(e) = app.error {
        return Err(e);
    }
    if smoke {
        range::verify(&app.game)?;
    }
    Ok(())
}

struct Desktop<'a> {
    game: Runtime<'a>,
    window: Option<Window>,
    last: Instant,
    smoke: bool,
    focused: bool,
    minimized: bool,
    manual_pause: bool,
    error: Option<String>,
}

fn control(keys: &mut Input, code: KeyCode, down: bool) {
    use KeyCode::*;
    match code {
        KeyW => keys.forward = down,
        KeyS => keys.back = down,
        KeyA => keys.left = down,
        KeyD => keys.right = down,
        ArrowLeft => keys.turn_left = down,
        ArrowRight => keys.turn_right = down,
        ArrowUp => keys.up = down,
        ArrowDown => keys.down = down,
        Space if down => keys.fire = true,
        _ => (),
    }
}

// Exercise the desktop bindings against an independent headless command stream.
fn scripted_keys(tick: u32, keys: &mut Input) {
    use KeyCode::*;
    match tick {
        1 => control(keys, KeyW, true),
        31 => {
            control(keys, KeyW, false);
            control(keys, Space, true);
        }
        61 => control(keys, Space, true),
        32 | 62 => control(keys, Space, false),
        _ => (),
    }
}

impl Desktop<'_> {
    fn sync_pause(&mut self) {
        let pause = self.manual_pause || !self.focused || self.minimized;
        if pause != self.game.paused {
            self.game.pause(pause);
            self.last = Instant::now();
            self.title();
        }
    }

    fn title(&self) {
        let Some(window) = &self.window else {
            return;
        };
        let g = &self.game;
        let hits = g.world.impacts();
        let last = hits.last().map_or("-", |h| g.scene.id(h.member));
        let [x, _, z] = g.pose.eye.to_array();
        let state = if g.paused { "Paused" } else { "Range" };
        window.set_title(&format!(
            "{state} | tick {} | x {x:.2} z {z:.2} | aim {:.0}° {:.0}° | shots {} | hits {} ({last}) | pieces {} | dropped ticks {}",
            g.tick, g.pose.yaw.to_degrees(), g.pose.pitch.to_degrees(),
            g.shots,hits.len(),g.world.pieces().len(),g.clock.discarded
        ));
    }

    fn key(&mut self, events: &ActiveEventLoop, code: KeyCode, down: bool) {
        use KeyCode::*;
        match code {
            Escape if down => events.exit(),
            KeyP if down && self.focused => {
                self.manual_pause = !self.manual_pause;
                self.sync_pause();
            }
            KeyR if down && self.focused => {
                self.game.reset();
                self.last = Instant::now();
                self.title();
            }
            _ if self.game.paused => (),
            _ => control(&mut self.game.input, code, down),
        }
    }

    fn advance(&mut self) {
        let now = Instant::now();
        let elapsed = now - self.last;
        self.last = now;
        let g = &mut self.game;
        let previous = g.tick;
        let hits = g.world.impacts().len();
        if self.smoke {
            // A delayed final wake must still stop at the exact end of the script.
            let units = u128::from(range::END - g.tick) * TICK;
            let limit = Duration::from_nanos(units.div_ceil(u128::from(HZ)) as u64);
            g.advance(elapsed.min(limit), scripted_keys);
        } else {
            g.advance(elapsed, |_, _| {});
        }
        if previous == g.tick {
            return;
        }
        if !self.smoke {
            for hit in &g.world.impacts()[hits..] {
                println!("Tick {} hit {}", hit.tick, g.scene.id(hit.member));
            }
        }
        if previous / 6 != g.tick / 6 || hits != g.world.impacts().len() {
            self.title();
        }
    }
}

impl ApplicationHandler for Desktop<'_> {
    fn resumed(&mut self, events: &ActiveEventLoop) {
        if self.window.is_none() {
            let attrs = Window::default_attributes()
                .with_visible(!self.smoke)
                .with_inner_size(LogicalSize::new(950., 90.))
                .with_title("Salt Creek | synthetic range");
            match events.create_window(attrs) {
                Ok(window) => self.window = Some(window),
                Err(e) => {
                    self.error = Some(e.to_string());
                    events.exit();
                    return;
                }
            }
        }
        self.focused = self.smoke || self.window.as_ref().unwrap().has_focus();
        self.last = Instant::now();
        self.sync_pause();
        self.title();
    }

    fn suspended(&mut self, _: &ActiveEventLoop) {
        self.focused = false;
        self.sync_pause();
    }

    fn window_event(&mut self, events: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        if matches!(event, WindowEvent::CloseRequested | WindowEvent::Destroyed) {
            events.exit();
            return;
        }
        if self.smoke {
            return;
        }
        // Do not apply newly arrived input retroactively to overdue ticks.
        self.advance();
        match event {
            WindowEvent::Focused(focused) => {
                self.focused = focused;
                self.sync_pause();
            }
            WindowEvent::Resized(size) => {
                self.minimized = size.width == 0 || size.height == 0;
                self.sync_pause();
            }
            WindowEvent::KeyboardInput {
                event,
                is_synthetic: false,
                ..
            } if !event.repeat => {
                if let PhysicalKey::Code(code) = event.physical_key {
                    self.key(events, code, event.state.is_pressed());
                }
            }
            WindowEvent::MouseInput {
                state: ElementState::Pressed,
                button: MouseButton::Left,
                ..
            } if !self.game.paused => self.game.input.fire = true,
            _ => (),
        }
    }

    fn about_to_wait(&mut self, events: &ActiveEventLoop) {
        if self.window.is_none() || self.game.paused {
            events.set_control_flow(ControlFlow::Wait);
            return;
        }
        self.advance();
        if self.smoke && self.game.tick == range::END {
            events.exit();
        } else {
            events.set_control_flow(ControlFlow::WaitUntil(
                self.last + self.game.clock.until_tick(),
            ));
        }
    }
}
