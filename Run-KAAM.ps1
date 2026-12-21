$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$url = 'http://localhost:4000'
$healthUrl = "$url/api/health"

try {
    $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
} catch {
    $health = $null
}

if (-not $health.ok) {
    Start-Process -FilePath $env:ComSpec -ArgumentList '/k', 'npm.cmd start' -WorkingDirectory $projectDir

    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        Start-Sleep -Seconds 2
        try {
            $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
            if ($health.ok) {
                break
            }
        } catch {
            $health = $null
        }
    }
}

if (-not $health.ok) {
    throw 'KAAM did not start. Check the KAAM Server window for errors.'
}

Start-Process $url
