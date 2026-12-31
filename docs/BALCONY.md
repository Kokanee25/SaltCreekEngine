# What happens when a balcony loses a post?

**The test balcony stayed up after the left post split.** At the end of the same walk the left corner was down 9.91 mm, compared with 0.05 mm on three posts. With a weakened left wall joint, one nail pulled free and the corner stayed 7.85 mm down after unloading.

![Corner drop at each point in the walking test](BALCONY.svg)

[Measured checkpoints](BALCONY.csv) · [Rust model and tests](../simulation/src/western/balcony.rs) · [Master list](NEXT.md)

## Where the weight went

| Test | Left corner, loaded | After unloading | Middle post, loaded |
| --- | ---: | ---: | ---: |
| Intact | 0.05 mm | 0.01 mm | 442 N |
| Left post split | 9.91 mm | 1.38 mm | 1,241 N |
| Split and weak joint | 17.52 mm | 7.85 mm | 1,716 N |

Loaded values use tick 719, immediately before unloading. After unloading uses tick 999. Displacement is relative to an undeformed deck. Self-weight remains throughout. The weak joint has 10% of the normal yield forces at the leftmost wall seat, with unchanged initial stiffness.

- At tick 180 a ray hits the left post. A synthetic fracture threshold of 1,200 J/m² lets the hit split the post along the grain. Only a successful split takes away support. A miss and a bore below the fracture threshold both leave the post in place.
- At tick 300 an 800 N point load is applied on the right. From ticks 360 to 540 it moves 2.4 m to the left, 125 mm inside the front edge. It remains there until tick 720.
- At tick 719 the damaged deck twists. The left front corner drops while the opposite corner lifts clear of the right post. The difference in corner drops across the front, less the same difference across the back, is **14.61 mm**. The middle post and five wall connections carry the load. Negative wall forces mean restraint against uplift. Posts can only push. The far post comes back into contact after unloading in the normal-strength test.
- In the weak case the first nail is lost at tick 585. In a separate overload trial, replacing the 800 N load with 2,400 N at tick 720 releases the remaining two left nails at ticks 731 and 745. That corner stays connected through the deck. The next joist loses a nail at tick 805.

## Separate collapse control

After settling the undamaged, empty balcony, split **all three posts** and apply 750 N at each of the five front nodes. The final fastening releases on the 134th loaded step. The grid transfers once to a 19-box Jolt body using a plane fitted to its displacement and velocity, with 40.84 mm centre drop and 0.314 m/s downward speed. It lands on the test floor and sleeps after 75 subsequent steps in full mode and 54 in fast mode.

This control tests the handoff. It does not predict the load required to collapse a real balcony.

## Model and limits

This is a synthetic 2.4 × 2.0 m fixture, independent of Western and the playable saloon. The coupled solve has 45 nodes with vertical movement and two slopes each. Five joists, eight deck boards, back blocking, a front beam and rail contribute stiffness and mass. Wall seats have three fasteners each. The solver evaluates which surviving posts actually touch the deck on every step. The moving force and its height sample use the same four grid weights.

The grid uses small-deflection elastic bending. Twisting here means different vertical motion across the deck. Shear tearing between deck boards, separate railing failure, large rotations and a character's footsteps are outside this test. The split post pieces do not prop up the deck again. The released deck lands as one compound. Its pre-release surface does not drive live rendered meshes or Jolt character collision yet. The test values are synthetic game inputs.

The mirrored walk checks left/right symmetry. At settled checkpoints the damaged walk balances vertical load to within 0.01 N and roll moment to within 0.01 N·m. The CSV records values after each listed solve. A newly lost fastener changes the reaction on the next solve.

## Reproduce

Windows x64, Intel N100, release Rust, headless, 60 fixed steps per simulated second. The landing uses Jolt 5.5. No browser, GPU, window, drawing buffer or FPS measurement. [Native build and controls](CONTACTS.md#reproduce) run the landing check in both modes via `--landing`.

```text
cargo test --release --locked -p saltcreek-sim --lib balcony
cargo run --release --locked -p saltcreek-sim --example balcony
cargo run --release --locked -p saltcreek-sim --example balcony -- --all
cargo run --release --locked -p saltcreek-sim --example balcony -- --plot
```

The [report generator](../simulation/examples/balcony.rs) emits selected CSV checkpoints by default. The full output has 4,000 rows across four scenarios. The chart takes every third step of the first three scenarios through 16 simulated seconds. The displayed numbers use the unrounded tick 719 data.
