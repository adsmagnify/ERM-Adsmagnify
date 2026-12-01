# Installs the Adsmagnify office beacon on an always-on office PC.
#
# Run once in an Administrator PowerShell, on a PC connected to the office
# Wi-Fi or ethernet:
#   powershell -ExecutionPolicy Bypass -File .\scripts\install-office-beacon.ps1 -SiteUrl https://your-erm.vercel.app
#
# Leave out -Secret and one is generated for you. Put the same value in
# Vercel → Settings → Environment Variables as OFFICE_BEACON_SECRET, then
# redeploy.
#
# To remove it again:
#   powershell -ExecutionPolicy Bypass -File .\scripts\install-office-beacon.ps1 -Uninstall

param(
  [string]$SiteUrl,
  [string]$Secret,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$taskName = 'Adsmagnify Office Beacon'
$installDir = Join-Path $env:ProgramData 'AdsmagnifyBeacon'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  throw 'Run this in PowerShell opened with "Run as administrator".'
}

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
  if (Test-Path $installDir) { Remove-Item -Recurse -Force $installDir }
  Write-Output 'Office beacon removed.'
  exit 0
}

if (-not $SiteUrl -or $SiteUrl -notmatch '^https?://') {
  throw 'Pass -SiteUrl with your ERM address, e.g. -SiteUrl https://your-erm.vercel.app'
}

$generated = $false
if (-not $Secret) {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $Secret = ($bytes | ForEach-Object { $_.ToString('x2') }) -join ''
  $generated = $true
}
if ($Secret.Length -lt 24) {
  throw 'The secret must be at least 24 characters.'
}

New-Item -ItemType Directory -Force -Path $installDir | Out-Null
Copy-Item -Force -Path (Join-Path $PSScriptRoot 'office-beacon.ps1') -Destination $installDir

$config = @{
  url    = $SiteUrl.TrimEnd('/') + '/api/office/beacon'
  secret = $Secret
} | ConvertTo-Json
Set-Content -Path (Join-Path $installDir 'config.json') -Value $config -Encoding UTF8

# Only SYSTEM and Administrators can read the folder (it holds the secret).
& icacls.exe $installDir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null

$script = Join-Path $installDir 'office-beacon.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$triggers = @(
  (New-ScheduledTaskTrigger -AtStartup),
  (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 2))
)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2)
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers `
  -Settings $settings -Principal $principal -Force | Out-Null

Write-Output "Installed. '$taskName' runs every 2 minutes and at startup."
Write-Output "Log: $(Join-Path $installDir 'beacon.log')"
Write-Output ''
if ($generated) {
  Write-Output 'Your beacon secret (add it to Vercel as OFFICE_BEACON_SECRET, then redeploy):'
  Write-Output ''
  Write-Output "  $Secret"
  Write-Output ''
}
Write-Output 'Testing now...'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script
Write-Output ''
Write-Output 'If the test says HTTP 503 or 401, the secret is not in Vercel yet. It will start'
Write-Output 'working on its own once you add it and redeploy.'
Write-Output 'Keep this PC from sleeping: Settings > System > Power & sleep > Sleep: Never.'
