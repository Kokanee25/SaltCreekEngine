"""Build the optional headless contact host with Godot 4.7.2's Jolt sources."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import os
import platform
import subprocess
import sys
import shutil
import json

# Usage: python tools/build_contacts.py <godot>/thirdparty/jolt_physics
root = Path(__file__).resolve().parents[1]
src = Path(sys.argv[1]).resolve()
windows = platform.system() == 'Windows'
cxx = os.environ.get('CXX', 'clang++' if windows else 'c++')
flags = [cxx, '-std=c++17', '-DNDEBUG', '-O2', '-fno-rtti', '-ffp-contract=off',
         '-I', str(src)]
if not windows:
    flags.append('-fPIC')
if not (src / 'Jolt/Jolt.h').is_file() or not (src / 'LICENSE').is_file():
    sys.exit('Expected the thirdparty/jolt_physics directory from Godot 4.7.2')
key = hashlib.sha256(str(flags).encode())
key.update(subprocess.check_output([cxx, '--version']))
for path in sorted((src / 'Jolt').rglob('*')):
    if path.is_file():
        key.update(path.read_bytes())
out = root / 'target' / 'contacts' / key.hexdigest()[:12]
out.mkdir(exist_ok=True, parents=True)

def compile_one(path):
    obj = out / (path.stem + '.o')
    if not obj.is_file() or path == wrapper:
        temp = obj.with_suffix('.tmp')
        subprocess.run(flags + ['-c', str(path), '-o', str(temp)], check=True)
        temp.replace(obj)
    return str(obj)

wrapper = root / 'physics/contacts.cpp'
with ThreadPoolExecutor(max_workers=int(os.environ.get('JOBS', 3))) as pool:
    objects = list(pool.map(compile_one, sorted((src/'Jolt').rglob('*.cpp'))))
print('Built Jolt',len(objects),flush=True)
objects.append(compile_one(wrapper))
lib = out / ('contacts.dll' if windows else 'libcontacts.so')
link = ['-Wl,--out-implib,'+str(out/'libcontacts.dll.a')] if windows else ['-pthread']
subprocess.run([cxx, '-shared', *objects, *link, '-o', str(lib)], check=True)
# The portable example stays available without a native toolchain. Link the
# optional build in its own target dir so the ordinary cargo command is unchanged.
host = out / 'host'
subprocess.run(['cargo','rustc','--locked','--release','--target-dir',str(host),
                '-p','saltcreek-sim','--example','western_scale','--',
                '--cfg','native_contacts','-L','native='+str(out)], cwd=root, check=True)
bin_dir = root/'target'/'contact-run'
bin_dir.mkdir(exist_ok=True)
exe = 'western_scale.exe' if windows else 'western_scale'
shutil.copy2(host/'release'/'examples'/exe,bin_dir/exe)
shutil.copy2(lib,bin_dir/lib.name)
shutil.copy2(src/'LICENSE',bin_dir/'JOLT-LICENSE.txt')
if windows:
    # With llvm-mingw the shared C++ runtime is next to clang++.
    toolchain = Path(shutil.which(cxx)).parent
    for name in ['libc++.dll','libunwind.dll','libwinpthread-1.dll']:
        if (toolchain/name).is_file():
            shutil.copy2(toolchain/name,bin_dir/name)
env = os.environ.copy()
env['LD_LIBRARY_PATH'] = str(bin_dir) + os.pathsep + env.get('LD_LIBRARY_PATH','')
for mode in ([], ['--fast']):
    for case in ('drop', 'buried', 'below', 'release'):
        frames = json.loads(subprocess.check_output(
            [str(bin_dir/exe), '--control', case, *mode], env=env))
        if len(frames) != 181 or [r[0] for r in frames] != list(range(181)):
            sys.exit(f'Incomplete {case} control')
        if case in ('below', 'release'):
            if frames[-1][-1] or frames[-1][1][1] >= -5:
                sys.exit(f'Stuck block in {case} control')
        elif not frames[-1][-1]:
            sys.exit(f'Unsettled block in {case} control')
        first = next((r[0] for r in frames if r[-1]), None)
        if case == 'release' and (not frames[89][-1] or frames[90][-1]):
            sys.exit('Removing support failed to wake the block')
        if mode and case == 'release' and first >= 60:
            sys.exit('Fast hold did not engage before ordinary sleep')
        print('fast' if mode else 'full', case, 'passed. First sleep', first)
    subprocess.run([str(bin_dir/exe), '--landing', *mode], check=True, env=env)
subprocess.run([sys.executable, str(root/'tools/check_contact_pair.py'), str(bin_dir/exe)],
               check=True, env=env)
print(bin_dir/exe)
