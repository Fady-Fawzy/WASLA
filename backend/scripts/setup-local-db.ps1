# WASLA local PostgreSQL setup (Windows, native PostgreSQL install).
#
# Creates the wasla_app role and the wasla_dev / wasla_test databases, then writes backend/.env.
# You are prompted once for the PostgreSQL superuser password; it is never stored.
# The wasla_app password is generated randomly and written only to backend/.env (git-ignored).
#
# Usage (from the backend folder):
#   powershell -ExecutionPolicy Bypass -File scripts/setup-local-db.ps1
#   powershell -ExecutionPolicy Bypass -File scripts/setup-local-db.ps1 -Port 5432 -SuperUser postgres -Force

param(
  [int]$Port = 5432,
  [string]$SuperUser = "postgres",
  [string]$PgBin = "",
  [switch]$Force
)

$ErrorActionPreference = "Stop"
$backendRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $backendRoot ".env"
$examplePath = Join-Path $backendRoot ".env.example"
$sqlPath = Join-Path $PSScriptRoot "create-local-db.sql"

if ((Test-Path $envPath) -and -not $Force) {
  Write-Error "backend/.env already exists. Re-run with -Force to regenerate the wasla_app password and overwrite it."
}

if (-not $PgBin) {
  $candidate = Get-ChildItem "C:\Program Files\PostgreSQL" -Directory -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.Name -replace '\D', '') } -Descending |
    Select-Object -First 1
  if (-not $candidate) { Write-Error "PostgreSQL not found under C:\Program Files\PostgreSQL. Pass -PgBin <path-to-bin>." }
  $PgBin = Join-Path $candidate.FullName "bin"
}
$psql = Join-Path $PgBin "psql.exe"
if (-not (Test-Path $psql)) { Write-Error "psql.exe not found at $psql" }

# 32 random bytes -> 64 hex chars (URL-safe, no escaping needed in connection strings).
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$appPassword = -join ($bytes | ForEach-Object { $_.ToString("x2") })

Write-Host "Connecting to PostgreSQL on 127.0.0.1:$Port as '$SuperUser' (you will be prompted for its password)..."
& $psql -h 127.0.0.1 -p $Port -U $SuperUser -d postgres -v "app_password=$appPassword" -f $sqlPath
if ($LASTEXITCODE -ne 0) { Write-Error "psql failed (exit $LASTEXITCODE). Nothing was written to backend/.env." }

$content = Get-Content $examplePath -Raw
$content = $content -replace "REPLACE_WITH_LOCAL_DEV_PASSWORD", $appPassword
$content = $content -replace "127\.0\.0\.1:5433", "127.0.0.1:$Port"
$content = $content -replace "(?m)^POSTGRES_PORT=.*$", "POSTGRES_PORT=$Port"
$content = $content -replace "(?m)^POSTGRES_PASSWORD=.*$", "POSTGRES_PASSWORD=$appPassword"
[System.IO.File]::WriteAllText($envPath, $content, (New-Object System.Text.UTF8Encoding($false)))

Write-Host ""
Write-Host "Done. backend/.env written (wasla_app on 127.0.0.1:$Port, databases wasla_dev and wasla_test)."
Write-Host "Next: npm run db:migrate"
