# Build a single-file Windows exe: embeds dist/index.html and compiles Launcher.cs.
# Usage: powershell -ExecutionPolicy Bypass -File build-exe.ps1
# Output: exe/SkinEditor.exe  (rename it freely, e.g. to the app's Chinese name)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$here = Join-Path $root 'exe'
$distHtml = Join-Path $root 'dist\index.html'

if (-not (Test-Path $distHtml)) { throw 'dist/index.html is missing, run "node build.mjs" first' }

Copy-Item $distHtml (Join-Path $here 'index.html') -Force

$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = 'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'csc.exe not found (.NET Framework)' }

Push-Location $here
try {
  & $csc /nologo /target:winexe '/out:SkinEditor.exe' /resource:index.html,SkinEditor.index.html /win32icon:icon.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll Launcher.cs AssemblyInfo.cs
  if (-not (Test-Path 'SkinEditor.exe')) { throw 'compile failed' }
  $size = [math]::Round((Get-Item 'SkinEditor.exe').Length / 1KB)
  Write-Host ('OK -> ' + (Join-Path $here 'SkinEditor.exe') + '  (' + $size + ' KB)')
}
finally {
  Pop-Location
}
