# Walks through the installer on the build machine and takes a picture of each screen.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
New-Item -ItemType Directory -Force screens | Out-Null
function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $img = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($img); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $img.Save((Join-Path (Get-Location) "screens/$name.png")); $g.Dispose(); $img.Dispose()
}
$shell = New-Object -ComObject WScript.Shell
function Enter { $null = $shell.AppActivate('Blaise Setup'); Start-Sleep 1; $shell.SendKeys('{ENTER}') }
# a clean machine again
Get-Process Blaise -ErrorAction SilentlyContinue | Stop-Process -Force
Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs') -Recurse -Filter 'Uninstall Blaise.exe' | ForEach-Object { Start-Process $_.FullName -ArgumentList '/S' -Wait }
Start-Sleep 10
Start-Process dist/Blaise-Setup.exe; Start-Sleep 15; Shot '1-welcome'
Enter; Start-Sleep 4; Shot '2-choose'
Enter; Start-Sleep 2; Shot '3-installing'
Start-Sleep 40; Shot '4-finish'
Enter; Start-Sleep 25; Shot '5-app'
