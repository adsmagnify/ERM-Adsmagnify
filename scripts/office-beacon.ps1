# Adsmagnify office beacon.
#
# Tells the ERM which public IP the office internet is using right now, so
# clock in keeps working after the ISP changes it (router restart, power cut).
# install-office-beacon.ps1 copies this next to a config.json and runs it
# every 2 minutes. Safe to run by hand to test:
#   powershell -ExecutionPolicy Bypass -File C:\ProgramData\AdsmagnifyBeacon\office-beacon.ps1

$ErrorActionPreference = 'Stop'
$configPath = Join-Path $PSScriptRoot 'config.json'
$logPath = Join-Path $PSScriptRoot 'beacon.log'

function Write-BeaconLog([string]$Message) {
  $line = '{0}  {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Add-Content -Path $logPath -Value $line -Encoding UTF8
  Write-Output $line
}

function Limit-BeaconLog {
  if ((Test-Path $logPath) -and ((Get-Item $logPath).Length -gt 512KB)) {
    $keep = Get-Content -Path $logPath -Tail 2000
    Set-Content -Path $logPath -Value $keep -Encoding UTF8
  }
}

if (-not (Test-Path $configPath)) {
  Write-Output "Missing $configPath. Run install-office-beacon.ps1 first."
  exit 2
}

$config = Get-Content -Raw -Path $configPath | ConvertFrom-Json
$endpoint = [string]$config.url
$secret = [string]$config.secret
$anyOk = $false
$curl = Get-Command curl.exe -ErrorAction SilentlyContinue

if ($curl) {
  # Ping over IPv4 and IPv6 separately: phones may reach the ERM over either,
  # so the server should know both office addresses. IPv6 failing just means
  # the office line has no IPv6, which is fine.
  foreach ($family in @('4', '6')) {
    $out = & $curl.Source -s "-$family" -m 20 `
      -H "Authorization: Bearer $secret" `
      --data 'ping=1' `
      -w '\n%{http_code}' `
      $endpoint
    $exitCode = $LASTEXITCODE

    if ($exitCode -ne 0) {
      if ($family -eq '4') {
        Write-BeaconLog "IPv4: could not reach $endpoint (curl exit $exitCode)"
      }
      continue
    }

    $lines = @((($out | Out-String).Trim()) -split "`r?`n")
    $status = $lines[-1]
    $body = if ($lines.Length -gt 1) { $lines[0..($lines.Length - 2)] -join ' ' } else { '' }

    if ($status -eq '200') {
      $anyOk = $true
      $result = $body | ConvertFrom-Json
      $state = if ($result.changed) { 'NEW office IP saved' } else { 'unchanged' }
      Write-BeaconLog "IPv${family}: $($result.ip) $state"
    } else {
      Write-BeaconLog "IPv${family}: HTTP $status $body"
    }
  }
} else {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  try {
    $result = Invoke-RestMethod -Method Post -Uri $endpoint -Body 'ping=1' `
      -Headers @{ Authorization = "Bearer $secret" } -TimeoutSec 20
    $anyOk = $true
    $state = if ($result.changed) { 'NEW office IP saved' } else { 'unchanged' }
    Write-BeaconLog "$($result.ip) $state"
  } catch {
    Write-BeaconLog "Could not reach ${endpoint}: $($_.Exception.Message)"
  }
}

Limit-BeaconLog
if ($anyOk) { exit 0 } else { exit 1 }
