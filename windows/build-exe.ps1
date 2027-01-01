$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$CscPath = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$IconPath = Join-Path $PSScriptRoot "vocabscan.ico"
$SourcePath = Join-Path $PSScriptRoot "VocabScanLauncher.cs"
$OutputExe = Join-Path $ProjectRoot "VocabScan.exe"

if (-not (Test-Path $CscPath)) {
    throw "C# Compiler (csc.exe) nicht gefunden unter $CscPath"
}

if (-not (Test-Path $IconPath)) {
    python (Join-Path $PSScriptRoot "generate_icon.py")
}

$Assets = @(
    "index.html",
    "manifest.webmanifest",
    "version.json",
    "icon.svg",
    "sw.js",
    "css/styles.css",
    "js/app.js",
    "js/config.js",
    "js/srs.js",
    "js/sound.js",
    "js/speech.js",
    "js/storage.js",
    "js/githubSync.js",
    "js/gemini.js",
    "js/qrcode.js",
    "js/qrScanner.js",
    "js/vendor/jsqr.min.js",
    "js/icons.js",
    "js/views/dashboard.js",
    "js/views/scan.js",
    "js/views/practice.js",
    "js/views/library.js",
    "js/views/settings.js"
)

$CscArgs = @(
    "/nologo",
    "/target:winexe",
    "/optimize+",
    "/out:$OutputExe",
    "/win32icon:$IconPath",
    "/reference:System.dll",
    "/reference:System.Core.dll",
    "/reference:System.Windows.Forms.dll",
    "/reference:System.Drawing.dll"
)

foreach ($rel in $Assets) {
    $full = Join-Path $ProjectRoot ($rel -replace '/', '\')
    if (-not (Test-Path $full)) {
        throw "Fehlende App-Datei für EXE-Einbettung: $full"
    }
    $CscArgs += "/resource:$full,$rel"
}

$CscArgs += $SourcePath

Write-Host "Kompiliere $OutputExe mit $($Assets.Count) eingebetteten Web-Assets..."
& $CscPath @CscArgs
if ($LASTEXITCODE -ne 0) {
    throw "Kompilierung fehlgeschlagen (Exit Code $LASTEXITCODE)"
}

$SizeKb = [Math]::Round((Get-Item $OutputExe).Length / 1KB, 1)
Write-Host "Fertig: $OutputExe ($SizeKb KB)"
