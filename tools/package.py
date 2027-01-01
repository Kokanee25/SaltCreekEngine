"""Run on the target OS. Package only the expected outputs and test the archived copy."""
from pathlib import Path
import json
import os
import sys
import tempfile
import subprocess
import shutil
import platform
from zipfile import ZIP_DEFLATED, ZipFile

os_name = platform.system()
if len(sys.argv) > 1 and sys.argv[1] != os_name:
    raise ValueError("Package on the target platform")
expected = {"Windows": ["saltcreek-engine.exe", "Run.cmd", "Walk.cmd"],
            "Linux": ["saltcreek-engine"]}[os_name] + ["Report.md"]
out = Path("out")
dist = Path("dist")
dist.mkdir(exist_ok=True)
out.mkdir(exist_ok=True)
subprocess.run(["cargo", "test", "--release", "--locked"], check=True)
subprocess.run(["cargo", "build", "--release", "--locked"], check=True)
exe = expected[0]
shutil.copy2(Path("target/release") / exe, out / exe)
if os_name == "Windows":
    shutil.copy2("tools/Run.cmd", out / "Run.cmd")
    shutil.copy2("tools/Walk.cmd", out / "Walk.cmd")
report = subprocess.check_output([str((out / exe).resolve())], timeout=30).replace(b"\r\n", b"\n")
(out / "Report.md").write_bytes(report)
if b"| 50 | 784850 |" not in report:
    raise ValueError("Missing the stress run")
(dist / f"{os_name}.md").write_bytes(report)
archive = dist / f"SaltCreekEngine-{os_name}.zip"
with ZipFile(archive, "w", ZIP_DEFLATED) as z:
    for name in expected:
        z.write(out / name, name)
with ZipFile(archive) as z:
    if z.testzip() or z.namelist() != expected or any(not z.read(f) for f in expected):
        raise ValueError("Invalid package")
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        z.extractall(tmp)
        binary = (Path(tmp) / exe).resolve()
        binary.chmod(0o755)
        smoke = subprocess.check_output([str(binary)], cwd=tmp, timeout=30)
        if smoke.replace(b"\r\n", b"\n") != report:
            raise ValueError("Packaged benchmark output changed")
        # The binary checks the exact hit and failure sequence before exiting.
        def runtime(mode, *args, prefix=()):
            raw = subprocess.check_output(
                [*prefix, str(binary), "runtime", mode, *args], cwd=tmp, timeout=20
            )
            print(mode, raw.decode("utf8").strip(), flush=True)
            return json.loads(raw)

        result = runtime("--headless")
        if result["scene"] != "synthetic-range" or result["ticks"] != 120:
            raise ValueError("Missing native runtime replay")
        walk = runtime("--walk-check")
        if walk["replay"]["verified_ticks"] != 300 or walk["crossed_at"] != 101:
            raise ValueError("Missing walk-through and reset replay")
        if os.environ.get("GITHUB_ACTIONS") == "true":
            prefix = [] if os_name == "Windows" else ["xvfb-run", "-a"]
            tape = Path(tmp).resolve() / "range.screplay"
            if runtime("--window-smoke", "--record", tape, prefix=prefix) != result:
                raise ValueError("Window and headless replays diverged")
            replay = runtime("--replay", tape)
            if replay != dict(verified_ticks=120, resets=0, pauses=0, final=result):
                raise ValueError("Recorded session diverged from the live window")
            rows = tape.read_text(encoding="utf8").splitlines()
            hit = json.loads(rows[31])
            hit["result"]["hits"][0][1] = "wrong-board"
            rows[31] = json.dumps(hit)
            tape.write_text("\n".join(rows), encoding="utf8")
            mismatch = subprocess.run(
                [str(binary), "runtime", "--replay", tape], cwd=tmp,
                capture_output=True, timeout=20,
            )
            if mismatch.returncode != 1 or not all(
                term in mismatch.stderr for term in (b"tick 31 ", b"wrong-board", b"hits")
            ):
                raise ValueError("Missing first divergent tick and member")
            print("Changed member rejected at tick 31")
print(report.decode("utf8"))
print(f"Verified {archive}")
