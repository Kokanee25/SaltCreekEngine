//! Event-driven window host. No graphics surface is created at this stage.
use super::*;
use recording::Recorder;
use std::io::{BufWriter, Write};
use std::time::Instant;
use winit::{
    application::ApplicationHandler,
    dpi::LogicalSize,
    event::{ElementState, MouseButton, WindowEvent},
    event_loop::{ActiveEventLoop, ControlFlow, EventLoop},
    keyboard::{KeyCode, PhysicalKey},
    window::{Window, WindowId},
};

pub(super) fn run(
    scene: &Building,
    smoke: bool,
    path: Option<&str>,
    free_camera: bool,
) -> Result<(), String> {
    let events = EventLoop::new().map_err(|e| e.to_string())?;
    let mut app = Desktop::new(scene, smoke, path.map(Recorder::create).transpose()?);
    app.game.free_camera = free_camera;
    if !smoke {
        println!("Synthetic range | No 3D yet. Read position and hits in the window title.");
        if free_camera {
            println!("Free camera diagnostic. Walking collision disabled.");
        } else {
            println!("Hold W to reach the board. Keep holding W and press Space to walk through to the stop.");
        }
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
    if let Some(writer) = app.recorder {
        writer
            .finish()
            .map_err(|e| format!("Cannot finish recording: {e}"))?;
        eprintln!("Saved recording to {}", path.unwrap());
    }
    Ok(())
}

struct Desktop<'a, W = BufWriter<std::fs::File>> {
    game: Runtime<'a>,
    recorder: Option<Recorder<W>>,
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

impl<'a, W: Write> Desktop<'a, W> {
    fn new(scene: &'a Building, smoke: bool, recorder: Option<Recorder<W>>) -> Self {
        Self {
            game: range::session(scene),
            recorder,
            window: None,
            last: Instant::now(),
            smoke,
            focused: false,
            minimized: false,
            manual_pause: false,
            error: None,
        }
    }

    fn focus(&mut self, focused: bool) {
        self.focused = focused;
        self.sync_pause();
    }

    fn resize(&mut self, width: u32, height: u32) {
        self.minimized = width == 0 || height == 0;
        self.sync_pause();
    }

    fn sync_pause(&mut self) {
        let pause = self.manual_pause || !self.focused || self.minimized;
        if pause != self.game.paused {
            if let Some(writer) = &mut self.recorder {
                if let Err(e) = writer.pause(self.game.tick, pause) {
                    self.error = Some(e.to_string());
                    return;
                }
            }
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
        let state = if g.paused {
            "Paused"
        } else if g.free_camera {
            "Free"
        } else {
            "Range"
        };
        let blocker = g.blocker().unwrap_or("-");
        window.set_title(&format!(
            "{state} | tick {} | x {x:.2} z {z:.2} | blocked by {blocker} | aim {:.0}° {:.0}° | shots {} | hits {} ({last}) | pieces {} | dropped ticks {}",
            g.tick, g.pose.yaw.to_degrees(), g.pose.pitch.to_degrees(),
            g.shots,hits.len(),g.world.pieces().len(),g.clock.discarded
        ));
    }

    fn key(&mut self, code: KeyCode, down: bool) {
        use KeyCode::*;
        match code {
            KeyP if down && self.focused => {
                self.manual_pause = !self.manual_pause;
                self.sync_pause();
            }
            KeyR if down && self.focused => {
                if let Some(writer) = &mut self.recorder {
                    if let Err(e) = writer.reset(self.game.tick) {
                        self.error = Some(e.to_string());
                        return;
                    }
                }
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
        self.advance_by(elapsed);
    }

    fn advance_by(&mut self, mut elapsed: Duration) {
        if self.error.is_some() {
            return;
        }
        let g = &mut self.game;
        let previous = g.tick;
        let old_contact = g.contact;
        let old_position = g.pose.eye;
        let failures = g.world.failures().len();
        let hits = g.world.impacts().len();
        if self.smoke {
            // A delayed final wake must still stop at the exact end of the script.
            let units = u128::from(range::END - g.tick) * TICK;
            let limit = Duration::from_nanos(units.div_ceil(u128::from(HZ)) as u64);
            elapsed = elapsed.min(limit);
        }
        let before: fn(u32, &mut Input) = if self.smoke { scripted_keys } else { |_, _| {} };
        if let Some(writer) = &mut self.recorder {
            if let Err(e) = g.drive(elapsed, before, |state, input| writer.tick(state, input)) {
                self.error = Some(format!("Cannot write recording: {e}"));
                return;
            }
        } else {
            g.advance(elapsed, before);
        }
        if previous == g.tick {
            return;
        }
        if !self.smoke {
            if old_contact != g.contact {
                match g.blocker() {
                    Some(id) => println!("Movement blocked by {id} at z {:.3} m", g.pose.eye.z),
                    None if g.pose.eye != old_position => {
                        println!("Movement clear at z {:.3} m", g.pose.eye.z)
                    }
                    None => (),
                }
            }
            for hit in &g.world.impacts()[hits..] {
                println!("Tick {} hit {}", hit.tick, g.scene.id(hit.member));
            }
            for &(tick, id) in &g.world.failures()[failures..] {
                println!("Tick {tick} broke {}", g.scene.id(id));
            }
        }
        if previous / 6 != g.tick / 6 || hits != g.world.impacts().len() || old_contact != g.contact
        {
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
        self.last = Instant::now();
        self.focus(self.smoke || self.window.as_ref().unwrap().has_focus());
        self.title();
    }

    fn suspended(&mut self, _: &ActiveEventLoop) {
        self.focus(false);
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
            WindowEvent::Focused(focused) => self.focus(focused),
            WindowEvent::Resized(size) => self.resize(size.width, size.height),
            WindowEvent::KeyboardInput {
                event,
                is_synthetic: false,
                ..
            } if !event.repeat => {
                if let PhysicalKey::Code(code) = event.physical_key {
                    if code == KeyCode::Escape && event.state.is_pressed() {
                        events.exit();
                    } else {
                        self.key(code, event.state.is_pressed());
                    }
                }
            }
            WindowEvent::MouseInput {
                state: ElementState::Pressed,
                button: MouseButton::Left,
                ..
            } => self.key(KeyCode::Space, true),
            _ => (),
        }
    }

    fn about_to_wait(&mut self, events: &ActiveEventLoop) {
        if self.error.is_some() {
            events.exit();
            return;
        }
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

#[cfg(test)]
mod tests {
    use super::*;
    use KeyCode::*;

    #[test]
    fn capture_across_focus_resize_pause_and_reset() {
        let scene = range::scene();
        let writer = Recorder::new(Vec::new()).unwrap();
        let mut app = Desktop::new(&scene, false, Some(writer));
        app.focus(true);
        app.key(KeyW, true);
        app.advance_by(Duration::from_millis(100));
        app.resize(800, 600);
        app.advance_by(Duration::from_millis(100));
        let moved = app.game.pose;
        assert!((moved.eye.z - 2.6).abs() < 1e-5);
        app.key(Space, true);
        app.focus(false);
        app.advance_by(Duration::from_secs(1));
        app.focus(true);
        app.advance_by(Duration::from_millis(50));
        assert_eq!(
            (app.game.tick, app.game.shots, app.game.pose),
            (15, 0, moved)
        );
        app.resize(0, 0);
        app.key(Space, true);
        app.advance_by(Duration::from_secs(3));
        app.resize(1024, 768);
        app.key(Space, true);
        app.advance_by(Duration::from_millis(50));
        assert_eq!(app.game.world.pieces().len(), 2);
        app.key(KeyP, true);
        app.focus(false);
        app.focus(true);
        app.key(KeyR, true);
        app.advance_by(Duration::from_secs(10));
        assert_eq!(app.game.tick, 0);
        app.key(KeyP, true);
        app.key(Space, true);
        app.advance_by(Duration::from_millis(50));
        assert!(app.error.is_none());
        let bytes = app.recorder.unwrap().finish().unwrap();
        let result = recording::verify(&scene, &bytes[..]).unwrap();
        assert_eq!(result["verified_ticks"], 21);
        assert_eq!(result["resets"], 1);
        assert_eq!(result["pauses"], 3);
        assert_eq!(
            result["final"]["hits"],
            serde_json::json!([[1, "board"], [2, "stop"]])
        );
        assert_eq!(result["final"], range::report(&app.game));
    }
}
