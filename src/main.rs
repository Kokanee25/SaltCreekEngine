use saltcreek_engine::{Building, MEMBERS};
mod render;
mod runtime;
mod study;

fn main() {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if args.first().is_some_and(|a| a == "sun-reference") {
        if let Err(e) = render::calibration::sun::run(&args[1..]) {
            eprintln!("Sun reference failed: {e}");
            std::process::exit(1);
        }
        return;
    }
    if args.first().is_some_and(|a| a == "calibrate") {
        if let Err(e) = render::calibration::run(&args[1..]) {
            eprintln!("Calibration failed: {e}");
            std::process::exit(1);
        }
        return;
    }
    if args.first().is_some_and(|a| a == "runtime") {
        if let Err(e) = runtime::run(&args[1..]) {
            eprintln!("Runtime failed: {e}");
            std::process::exit(1)
        }
        return;
    }
    if args.first().is_some_and(|a| a == "live") {
        if let Err(e) = render::live::export(&args[1..]) {
            eprintln!("Live export failed: {e}");
            std::process::exit(1)
        }
        return;
    }
    if args.first().is_some_and(|a| a == "study") {
        if let Err(error) = study::run(&args[1..]) {
            eprintln!("Study failed: {error}");
            std::process::exit(1)
        }
        return;
    }
    if args.first().is_some_and(|a| a == "render") {
        if let Err(e) = render::run(&args[1..]) {
            eprintln!("Render failed: {e}");
            std::process::exit(1)
        }
        return;
    }
    println!("## Salt Creek · Building storage 01\n");
    println!("Synthetic buildings with {MEMBERS} pieces each.\n");
    println!("| Buildings | Pieces | Row data (MiB) |\n|---:|---:|---:|");
    for count in [1, 10, 50] {
        let mut town: Vec<_> = (0..count).map(|_| Building::fixture()).collect();
        let bytes: usize = town.iter().map(Building::bytes).sum();
        assert_eq!(town[count - 1].damage(42, 100), Some(0));
        assert_eq!(town.iter().map(Building::damaged).sum::<usize>(), 1);
        println!(
            "| {count} | {} | {:.2} |",
            count * MEMBERS,
            bytes as f64 / 1048576.0
        );
    }
    println!("\nOne damaged piece per run. All other pieces stayed intact.");
    println!("\nOnly the row buffers are counted. This excludes assets, physics, support links and process overhead. The real hotel has not been imported.");
}
