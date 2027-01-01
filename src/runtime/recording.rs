//! Local JSON lines. Only commands drive playback. Expected observations are never
//! injected into the simulation. Emit newly appended events once, in source order.
use super::*;
use serde::{Deserialize, Serialize};
use std::fs::File;
use std::io::{self, BufRead, BufReader, BufWriter, Write};
use std::path::Path;

const FORMAT: u32 = 2;
const SCENE: &str = "synthetic-range";

#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
enum Record {
    Start {
        version: u32,
        scene: String,
        hz: u32,
    },
    Tick {
        tick: u32,
        input: Input,
        result: Observation,
    },
    Pause {
        at: u32,
        paused: bool,
    },
    Reset {
        at: u32,
    },
    End {
        ticks: u64,
        resets: u32,
        pauses: u32,
    },
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Observation {
    eye: [f32; 3],
    aim: [f32; 2],
    shots: u32,
    blocked: u32,
    movement_blocker: Option<String>,
    hits: Vec<(u32, String)>,
    failures: Vec<(u32, String)>,
    pieces: usize,
    in_flight: bool,
    pending: bool,
}

#[derive(Default)]
struct Cursor {
    hits: usize,
    failures: usize,
}

impl Cursor {
    fn observe(&mut self, game: &Runtime) -> Observation {
        let impacts = game.world.impacts();
        let broken = game.world.failures();
        let hits = impacts[self.hits..]
            .iter()
            .map(|h| (h.tick, game.scene.id(h.member).to_owned()))
            .collect();
        let failures = broken[self.failures..]
            .iter()
            .map(|&(tick, id)| (tick, game.scene.id(id).to_owned()))
            .collect();
        self.hits = impacts.len();
        self.failures = broken.len();
        Observation {
            eye: game.pose.eye.to_array(),
            aim: [game.pose.yaw, game.pose.pitch],
            shots: game.shots,
            blocked: game.blocked,
            movement_blocker: game.blocker().map(str::to_owned),
            hits,
            failures,
            pieces: game.world.pieces().len(),
            in_flight: game.world.in_flight(),
            pending: game.world.pending(),
        }
    }
}

impl Observation {
    fn check(&self, actual: &Self) -> Result<(), String> {
        // Absolute tolerances in metres and radians allow small libm differences.
        for (field, expected, got) in [
            ("eye", &self.eye[..], &actual.eye[..]),
            ("aim", &self.aim[..], &actual.aim[..]),
        ] {
            if expected
                .iter()
                .zip(got)
                .any(|(a, b)| !a.is_finite() || !b.is_finite() || (a - b).abs() > 1e-5)
            {
                return Err(format!("{field} expected {expected:?}, got {got:?}"));
            }
        }
        macro_rules! exact {
            ($($field:ident),*) => { $(
                if self.$field != actual.$field {
                    return Err(format!("{} expected {:?}, got {:?}", stringify!($field), self.$field, actual.$field));
                }
            )* }
        }
        exact!(
            movement_blocker,
            shots,
            blocked,
            hits,
            failures,
            pieces,
            in_flight,
            pending
        );
        Ok(())
    }
}

pub(super) struct Recorder<W = BufWriter<File>> {
    out: W,
    cursor: Cursor,
    ticks: u64,
    resets: u32,
    pauses: u32,
}

impl Recorder {
    pub fn create(path: &str) -> Result<Self, String> {
        if Path::new(path).extension().and_then(|s| s.to_str()) != Some("screplay") {
            return Err("Choose a new file ending in .screplay".into());
        }
        let file = File::create_new(path).map_err(|e| format!("Cannot create {path}: {e}"))?;
        Self::new(BufWriter::new(file)).map_err(|e| e.to_string())
    }
}

impl<W: Write> Recorder<W> {
    pub(super) fn new(out: W) -> io::Result<Self> {
        let mut writer = Self {
            out,
            cursor: Cursor::default(),
            ticks: 0,
            resets: 0,
            pauses: 0,
        };
        writer.write(Record::Start {
            version: FORMAT,
            scene: SCENE.into(),
            hz: HZ,
        })?;
        Ok(writer)
    }

    fn write(&mut self, record: Record) -> io::Result<()> {
        serde_json::to_writer(&mut self.out, &record)?;
        self.out.write_all(b"\n")
    }

    pub fn tick(&mut self, game: &Runtime, input: Input) -> io::Result<()> {
        let result = self.cursor.observe(game);
        self.ticks += 1;
        self.write(Record::Tick {
            tick: game.tick,
            input,
            result,
        })
    }

    pub fn pause(&mut self, at: u32, paused: bool) -> io::Result<()> {
        self.pauses += u32::from(paused);
        self.write(Record::Pause { at, paused })
    }

    pub fn reset(&mut self, at: u32) -> io::Result<()> {
        self.cursor = Cursor::default();
        self.resets += 1;
        self.write(Record::Reset { at })
    }

    pub fn finish(mut self) -> io::Result<W> {
        self.write(Record::End {
            ticks: self.ticks,
            resets: self.resets,
            pauses: self.pauses,
        })?;
        self.out.flush()?;
        Ok(self.out)
    }
}

pub(super) fn play(scene: &Building, path: &str) -> Result<(), String> {
    let input = File::open(path).map_err(|e| format!("Cannot open {path}: {e}"))?;
    let report = verify(scene, BufReader::new(input))?;
    println!("{report}");
    Ok(())
}

pub(super) fn verify(
    scene: &Building,
    mut input: impl BufRead,
) -> Result<serde_json::Value, String> {
    let mut g = range::session(scene);
    let mut cursor = Cursor::default();
    let (mut ticks, mut resets, mut pauses) = (0_u64, 0_u32, 0_u32);
    let mut line = Vec::new();
    let mut ended = false;
    for number in 1_u64.. {
        line.clear();
        // Bound the parser's working buffer even for a damaged file.
        let n = io::Read::take(&mut input, 65537)
            .read_until(b'\n', &mut line)
            .map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        if ended || n > 65536 {
            return Err(format!("Unexpected or oversized line {number}"));
        }
        let record: Record =
            serde_json::from_slice(&line).map_err(|e| format!("Line {number}: {e}"))?;
        if number == 1 {
            match record {
                Record::Start {
                    version,
                    scene,
                    hz: HZ,
                } if scene == SCENE && matches!(version, 1 | FORMAT) => {
                    // Version 1 predates walking collision.
                    g.free_camera = version == 1;
                }
                _ => return Err("Incompatible recording, scene or clock".into()),
            }
            continue;
        }
        match record {
            Record::Tick {
                tick,
                input,
                result,
            } if !g.paused && tick == g.tick + 1 => {
                g.step(input);
                ticks += 1;
                result.check(&cursor.observe(&g)).map_err(|why|
                    format!("Replay diverged after {resets} resets at tick {tick} (line {number}): {why}"))?;
            }
            Record::Pause { at, paused } if at == g.tick && g.paused != paused => {
                pauses += u32::from(paused);
                g.pause(paused);
            }
            Record::Reset { at } if at == g.tick => {
                resets += 1;
                g.reset();
                cursor = Cursor::default();
            }
            Record::End {
                ticks: t,
                resets: r,
                pauses: p,
            } if (t, r, p) == (ticks, resets, pauses) => ended = true,
            _ => {
                return Err(format!(
                    "Invalid event on line {number} after {resets} resets and tick {}",
                    g.tick
                ))
            }
        }
    }
    if !ended {
        return Err(format!("Incomplete recording after {ticks} ticks"));
    }
    Ok(
        serde_json::json!({"verified_ticks":ticks,"resets":resets,"pauses":pauses,"final":range::report(&g)}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn sample(scene: &Building) -> Vec<serde_json::Value> {
        let mut writer = Recorder::new(Vec::new()).unwrap();
        let mut g = range::session(scene);
        for _ in 0..20 {
            g.drive(Duration::from_millis(100), range::script, |state, input| {
                writer.tick(state, input)
            })
            .unwrap();
        }
        let raw = writer.finish().unwrap();
        raw.lines()
            .map(|l| serde_json::from_str(&l.unwrap()).unwrap())
            .collect()
    }

    fn read(scene: &Building, lines: &[serde_json::Value]) -> Result<serde_json::Value, String> {
        let mut raw = Vec::new();
        for line in lines {
            writeln!(raw, "{line}").unwrap();
        }
        verify(scene, &raw[..])
    }

    #[test]
    fn catch_up_keeps_intermediate_ticks_and_single_presses() {
        let scene = range::scene();
        let lines = sample(&scene);
        assert_eq!(lines.len(), 122);
        assert_eq!(
            read(&scene, &lines).unwrap()["final"],
            range::report(&range::replay(&scene, 60))
        );
        assert_eq!(lines[31]["input"]["fire"], true);
        assert_eq!(lines[32]["input"]["fire"], false);
        assert_eq!(lines[31]["result"]["failures"], json!([[31, "board"]]));
        assert_eq!(lines[32]["result"]["failures"], json!([]));
    }

    #[test]
    fn first_changed_command_pose_or_member_is_named() {
        let scene = range::scene();
        let mut lines = sample(&scene);
        lines[62]["result"]["hits"][0][1] = json!("wrong stop");
        let message = read(&scene, &lines).unwrap_err();
        assert!(
            message.contains("tick 62 ")
                && message.contains("wrong stop")
                && message.contains("got [(62,")
        );
        lines[31]["result"]["failures"][0][1] = json!("wrong failure");
        let message = read(&scene, &lines).unwrap_err();
        assert!(message.contains("tick 31 ") && message.contains("wrong failure"));
        lines[3]["result"]["eye"][0] = json!(0.001);
        let message = read(&scene, &lines).unwrap_err();
        assert!(message.contains("tick 3 ") && message.contains("eye"));
        lines[2]["input"]["turn_left"] = json!(true);
        assert!(read(&scene, &lines).unwrap_err().contains("tick 2 "));
    }

    #[test]
    fn legacy_free_camera_and_current_blocker_are_distinct() {
        let scene = range::scene();
        let mut g = range::session(&scene);
        let mut recorder = Recorder::new(Vec::new()).unwrap();
        for _ in 0..95 {
            let input = Input {
                forward: true,
                ..Input::default()
            };
            g.step(input);
            recorder.tick(&g, input).unwrap();
        }
        let bytes = recorder.finish().unwrap();
        let mut rows: Vec<serde_json::Value> = bytes
            .lines()
            .map(|l| serde_json::from_str(&l.unwrap()).unwrap())
            .collect();
        assert_eq!(rows[81]["result"]["movement_blocker"], "board");
        rows[81]["result"]["movement_blocker"] = json!("wrong");
        let message = read(&scene, &rows).unwrap_err();
        assert!(
            message.contains("tick 81 ")
                && message.contains("movement_blocker")
                && message.contains("board")
        );

        // Reconstruct the previous format using free movement through the plank.
        g.free_camera = true;
        g.reset();
        rows[0]["version"] = json!(1);
        for row in &mut rows[1..=95] {
            g.step(Input {
                forward: true,
                ..Input::default()
            });
            row["result"]["eye"] = json!(g.pose.eye.to_array());
            row["result"]
                .as_object_mut()
                .unwrap()
                .remove("movement_blocker");
        }
        assert!(g.pose.eye.z < 0.);
        assert_eq!(read(&scene, &rows).unwrap()["final"], range::report(&g));
    }

    #[test]
    fn refuses_incomplete_reordered_incompatible_and_trailing_records() {
        let scene = range::scene();
        let mut lines = sample(&scene);
        assert!(read(&scene, &lines[..121])
            .unwrap_err()
            .contains("Incomplete"));
        for (i, key, value) in [
            (0, "hz", json!(30)),
            (0, "version", json!(FORMAT + 1)),
            (0, "scene", json!("other")),
            (7, "tick", json!(6)),
            (121, "ticks", json!(100)),
        ] {
            let saved = lines[i][key].take();
            lines[i][key] = value;
            assert!(read(&scene, &lines).is_err());
            lines[i][key] = saved;
        }
        lines.push(lines[121].clone());
        assert!(read(&scene, &lines).is_err());
        assert!(verify(&scene, &b"{"[..]).is_err());
    }
}
