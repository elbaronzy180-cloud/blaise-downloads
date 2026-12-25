# Puts today's public version on the machine, updates it the way the app does, and checks nothing is lost.
$ErrorActionPreference = 'Stop'
Invoke-WebRequest 'https://github.com/elbaronzy180-cloud/blaise-downloads/releases/download/blaise/Blaise-Setup.exe' -OutFile old.exe -UseBasicParsing
Start-Process ./old.exe -ArgumentList '/S' -Wait; Start-Sleep 20
Get-Process Blaise -ErrorAction SilentlyContinue | Stop-Process -Force
$desk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Blaise.lnk'
$exe = Join-Path $env:LOCALAPPDATA 'Programs\blaise-desktop\Blaise.exe'
if (-not (Test-Path $exe)) { $exe = (Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs') -Recurse -Filter Blaise.exe | Select-Object -First 1).FullName }
Write-Host "before: app=$(Test-Path $exe) shortcut=$(Test-Path $desk) at $exe"
Start-Process ./dist/Blaise-Setup.exe -ArgumentList '/S','--updated' -Wait; Start-Sleep 25
Write-Host "after: app=$(Test-Path $exe) shortcut=$(Test-Path $desk) version=$((Get-Item $exe).VersionInfo.FileVersion)"
if (-not (Test-Path $exe)) { throw 'The update lost the app' }
if (-not (Test-Path $desk)) { throw 'The update lost the desktop shortcut' }
