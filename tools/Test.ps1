$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
$oldPath = $env:PATH
$oldRust = $env:RUSTUP_HOME
$oldCargo = $env:CARGO_HOME
$oldUtf = $env:PYTHONUTF8
try {
    if (Test-Path -LiteralPath '.local/cargo/bin/cargo.exe') {
        $env:RUSTUP_HOME = "$PWD\.local\rustup"
        $env:CARGO_HOME = "$PWD\.local\cargo"
        $env:PATH = "$env:CARGO_HOME\bin;$env:PATH"
    }
    $env:PYTHONUTF8 = '1'
    python tools/package.py
    if ($LASTEXITCODE -ne 0) { throw 'Build, test or packaging failed' }
} finally {
    $env:PATH = $oldPath
    $env:RUSTUP_HOME = $oldRust
    $env:CARGO_HOME = $oldCargo
    $env:PYTHONUTF8 = $oldUtf
    Pop-Location
}
