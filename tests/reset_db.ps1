# Rebuilds the BRMS database from scratch (all tables, sample data, procedures, triggers, views).
# Run from the main project folder:   powershell -ExecutionPolicy Bypass -File tests\reset_db.ps1
# Add -Demo to also create the live demo slot for check-in and no-show testing.
param([switch]$Demo)
# Continue: psql prints NOTICE lines on stderr, which Windows PowerShell would otherwise treat as errors.
$ErrorActionPreference = 'Continue'
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
if (Test-Path $pgBin) { $env:Path = "$pgBin;$env:Path" }
if (-not $env:PGPASSWORD) {
  $sec = Read-Host 'PostgreSQL password for user postgres' -AsSecureString
  $env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}
$files = 'sql\schema.sql','sql\seed.sql','sql\01_member1_booking.sql','sql\02_member2_admin.sql','sql\03_member3_waitlist_checkin.sql'
if ($Demo) { $files += 'tests\demo_live_slot.sql' }
$exists = & psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='brms_db'"
if ("$exists".Trim() -ne '1') { & psql -U postgres -c "CREATE DATABASE brms_db;" }
foreach ($f in $files) {
  Write-Host "Running $f"
  & psql -U postgres -d brms_db -q -v ON_ERROR_STOP=1 -f $f 2>&1 | Where-Object { "$_" -notmatch 'NOTICE|DETAIL|drop cascades' }
  if ($LASTEXITCODE -ne 0) { Write-Host "FAILED on $f" -ForegroundColor Red; exit 1 }
}
& psql -U postgres -d brms_db -c "SELECT (SELECT count(*) FROM room) AS rooms, (SELECT count(*) FROM user_account) AS users, (SELECT count(*) FROM booking) AS bookings;"
Write-Host 'Database ready.' -ForegroundColor Green
