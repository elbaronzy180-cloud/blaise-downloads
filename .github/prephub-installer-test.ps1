# Proves on a real Windows machine that (1) the new installer updates the published app silently without
# touching the person's choices, and (2) its pages work and the extras do what they say.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$new = Resolve-Path 'prephub/dist/PrepHub-Setup.exe'
$shots = New-Item -ItemType Directory -Force 'installer-shots'
$desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Prep Hub.lnk'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Prep Hub.lnk'
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
function Check($name, $ok) { if (-not $ok) { throw "FAILED: $name" }; Write-Host "ok   $name" }
function Entry { Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object { $_.DisplayName -like 'Prep Hub*' } | Select-Object -First 1 }
function Silent($file, $arguments) { $p = Start-Process $file -ArgumentList $arguments -PassThru -Wait; Start-Sleep 5; return $p.ExitCode }
function Quit { Get-Process 'Prep Hub' -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 3 }
function Gone { $u = (Entry).UninstallString; if ($u) { $exe = ($u -split '"')[1]; Start-Process $exe -ArgumentList '/currentuser','/S' -Wait; Start-Sleep 8 } }

# updating is checked against the published installer; if there is none to fetch, the new one must still be publishable
$published = $true
try { Invoke-WebRequest 'https://github.com/elbaronzy180-cloud/blaise-downloads/releases/download/prephub/PrepHub-Setup.exe' -OutFile old.exe }
catch { $published = $false; Write-Host '::warning::There is no published installer to update from' }
if ($published) {
Check 'published version installs' ((Silent (Resolve-Path old.exe) '/S') -eq 0)
Quit
$before = (Entry).DisplayVersion
$where = Split-Path (((Entry).UninstallString -split '"')[1])
Remove-Item $desktop -ErrorAction SilentlyContinue   # the person removed their desktop shortcut
Check 'silent update runs' ((Silent $new '/S','--updated') -eq 0)
Quit
# compared with the version just built, so building the same release again can still pass
$built = (Get-Content prephub/package.json -Raw | ConvertFrom-Json).version
Check "updated from $before to $((Entry).DisplayVersion)" ((Entry).DisplayVersion -eq $built)
Check 'stays in the same folder' (Test-Path (Join-Path $where 'Prep Hub.exe'))
Check 'removed desktop shortcut stays removed' (-not (Test-Path $desktop))
Check 'Start menu shortcut kept' (Test-Path $menu)
Check 'update did not add start-with-Windows' (-not (Get-ItemProperty $run -ErrorAction SilentlyContinue).PrepHub)
Gone
Check 'uninstalls' (-not (Test-Path (Join-Path $where 'Prep Hub.exe')))
}

$shell = New-Object -ComObject WScript.Shell
function Shot($n) { $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $bmp.Save("$shots\$n.png"); $g.Dispose(); $bmp.Dispose() }
function Keys($k) { $null = $shell.AppActivate('Prep Hub Setup'); Start-Sleep 1; [System.Windows.Forms.SendKeys]::SendWait($k); Start-Sleep 1 }
$p = Start-Process $new -PassThru
Start-Sleep 12; $null = $shell.AppActivate('Prep Hub Setup'); Start-Sleep 1; Shot '1-welcome'
Keys '{ENTER}'; Start-Sleep 3; Shot '2-extras'
# the desktop box off and the start-with-Windows box on, by their keyboard letters
Keys '%d'; Keys '%w'; Shot '2-extras-changed'
Keys '{ENTER}'; Start-Sleep 2; Shot '3-installing'
Start-Sleep 40; $null = $shell.AppActivate('Prep Hub Setup'); Start-Sleep 1; Shot '4-finish'
Keys '{ENTER}'; Start-Sleep 12; Shot '5-app-open'
$where = Split-Path (((Entry).UninstallString -split '"')[1])   # a new install picks its own folder
Check 'app is installed' (Test-Path (Join-Path $where 'Prep Hub.exe'))
Check 'app opens from the last page' ([bool](Get-Process 'Prep Hub' -ErrorAction SilentlyContinue))
Check 'no desktop shortcut when unticked' (-not (Test-Path $desktop))
Check 'starts with Windows when ticked' ([bool](Get-ItemProperty $run -ErrorAction SilentlyContinue).PrepHub)
Check 'app links registered' (Test-Path 'HKCU:\Software\Classes\nsmqprephub\shell\open\command')
# closing the window must leave Prep Hub by the clock, so notifications keep arriving
$w = Get-Process 'Prep Hub' | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
Check 'has a window to close' ([bool]$w)
$null = $w.CloseMainWindow(); Start-Sleep 5; Shot '6-window-closed'
Check 'still running after the window is closed' ([bool](Get-Process 'Prep Hub' -ErrorAction SilentlyContinue))
Quit
Gone
Check 'uninstall removes the startup entry' (-not (Get-ItemProperty $run -ErrorAction SilentlyContinue).PrepHub)
