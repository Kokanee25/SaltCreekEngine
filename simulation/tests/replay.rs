//! The generated scene is local. CI builds it before selecting these tests.
use saltcreek_sim::Replay;

fn fixture() -> Vec<u8> {
    let path =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../out/occidental-replay.json");
    std::fs::read(path).expect("Run node tools/export_replay.cjs first")
}

#[test]
#[ignore = "requires exported Occidental"]
fn six_shots_and_independent_corner_release() {
    let replay = Replay::load(&fixture());
    assert_eq!(replay.hits, [3400, 3400, 3399, 3399, 3398, 3398]);
    assert_eq!(replay.rays.len(), replay.hits.len());
    let mut house = replay.intact.clone();
    for (i, ray) in replay.rays.iter().enumerate() {
        let (id, _) = house.shoot(*ray).unwrap();
        assert_eq!(id, replay.hits[i]);
        for _ in 0..36 {
            house.tick();
        }
        assert_eq!(house.pierced(), i / 2 + 1);
        assert_eq!(house.removed(), (i + 1) / 2);
    }
    assert!(house.fallen().is_empty());
    let mut corner = replay.intact.clone();
    corner.release(&replay.release);
    for tick in 0..=360 {
        if tick > 0 {
            corner.tick();
        }
        let mut expected: Vec<_> = replay
            .failures
            .iter()
            .filter_map(|&(t, id)| (t <= tick).then_some(id))
            .collect();
        expected.sort_unstable();
        assert_eq!(corner.fallen(), expected, "tick {tick}");
    }
    assert!(corner.sleeping());
    assert_eq!(corner.fallen().len(), 50);
    assert_eq!(house.removed(), 3);
    assert_eq!(replay.intact.removed(), 0);
    assert!(replay.intact.fallen().is_empty());
}

#[test]
#[ignore = "requires exported Occidental"]
fn piercing_and_identity_survive_reordering() {
    let mut json: serde_json::Value = serde_json::from_slice(&fixture()).unwrap();
    let mut a = Replay::load(&fixture());
    let rows = json["boards"].as_array_mut().unwrap();
    rows.reverse();
    for (i, row) in rows.iter_mut().enumerate() {
        row["source"] = i.into();
    }
    let mut b = Replay::load(&serde_json::to_vec(&json).unwrap());
    let ray = a.rays[0];
    let (id, key) = a.intact.shoot(ray).unwrap();
    let (new_id, new_key) = b.intact.shoot(ray).unwrap();
    assert_ne!(id, new_id);
    assert_eq!(key, new_key);
    assert_ne!(a.intact.shoot(ray).map(|v| v.1), Some(key));
    assert_eq!(a.intact.removed(), 0);
}
