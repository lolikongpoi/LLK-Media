$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) {
    python -m venv .venv
    if ($LASTEXITCODE) {throw 'Cannot create virtual environment'}
}
& $python -m pip install -r requirements.txt pyinstaller==6.22.3
if ($LASTEXITCODE) {throw 'Dependency installation failed'}
if (Test-Path -LiteralPath 'dist\LLK Media\local') {throw 'Back up local data and move the old build before rebuilding.'}
& $python -m PyInstaller --onedir --windowed --name 'LLK Media' --icon "$PSScriptRoot\source\llk.ico" --add-data "$PSScriptRoot\source\web;web" source\main.py
if ($LASTEXITCODE) {throw 'Build failed'}
