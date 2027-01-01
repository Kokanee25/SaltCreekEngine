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
expected = {"Windows": ["saltcreek-engine.exe", "Run.cmd"],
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
        def runtime(mode, prefix=()):
            raw = subprocess.check_output(
                [*prefix, str(binary), "runtime", mode], cwd=tmp, timeout=20
            )
            print(mode, raw.decode("utf8").strip(), flush=True)
            return json.loads(raw)

        result = runtime("--headless")
        if result["scene"] != "synthetic-range" or result["ticks"] != 120:
            raise ValueError("Missing native runtime replay")
        if os.environ.get("GITHUB_ACTIONS") == "true":
            prefix = [] if os_name == "Windows" else ["xvfb-run", "-a"]
            if runtime("--window-smoke", prefix) != result:
                raise ValueError("Window and headless replays diverged")
print(report.decode("utf8"))
print(f"Verified {archive}")
