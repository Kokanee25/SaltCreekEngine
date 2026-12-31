"""Check the isolated simulation graph, including target-specific dependencies."""
import subprocess

# Review changes to the full graph, including build scripts and test helpers.
# Keep platform SDKs, window systems, codecs and GPU libraries in host packages.
allowed = {
    "saltcreek-sim", "glam", "serde_json", "itoa", "memchr", "zmij",
    "serde", "serde_core", "serde_derive", "proc-macro2", "quote", "syn",
    "unicode-ident",
}
tree = subprocess.check_output(
    ["cargo", "tree", "--locked", "-p", "saltcreek-sim", "--target", "all",
     "--all-features", "--edges", "normal,build,dev", "--prefix", "none",
     "--format", "{p}"],
    text=True,
)
packages = {line.split()[0] for line in tree.splitlines() if line.strip()}
if "saltcreek-sim" not in packages:
    raise SystemExit("Simulation package missing from dependency tree")
if extra := packages - allowed:
    raise SystemExit("Review new simulation dependencies: " + ", ".join(sorted(extra)))
print(f"Simulation dependency check passed across target conditions ({len(packages)-1} names)")
