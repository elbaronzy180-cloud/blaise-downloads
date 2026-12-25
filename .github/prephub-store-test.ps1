# Installs the Store package on this machine (signed with a throwaway certificate) and checks that it opens.
$ErrorActionPreference = 'Stop'
Copy-Item (Resolve-Path 'prephub/dist/PrepHub-Store.appx') test.appx
$cert = New-SelfSignedCertificate -Type Custom -Subject 'CN=C3CAF0B6-A9A8-4E84-95C0-53079584C431' -KeyUsage DigitalSignature -CertStoreLocation Cert:\CurrentUser\My -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
Export-Certificate -Cert $cert -FilePath test.cer | Out-Null
Import-Certificate -FilePath test.cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
$signtool = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\signtool.exe' | Sort-Object FullName | Select-Object -Last 1
& $signtool.FullName sign /fd SHA256 /sha1 $cert.Thumbprint test.appx
if ($LASTEXITCODE -ne 0) { throw 'signing failed' }
Add-AppxPackage test.appx
$app = Get-AppxPackage Froxlyn.PrepHub
if (-not $app) { throw 'FAILED: not installed' }
Write-Host "ok   installed $($app.Version)"
Start-Process "shell:AppsFolder\$($app.PackageFamilyName)!PrepHub"
Start-Sleep 20
$p = Get-Process 'Prep Hub' -ErrorAction SilentlyContinue
if (-not $p) { throw 'FAILED: the app did not stay open' }
Write-Host 'ok   opens and stays open'
$p | Stop-Process -Force
Remove-AppxPackage $app.PackageFullName
