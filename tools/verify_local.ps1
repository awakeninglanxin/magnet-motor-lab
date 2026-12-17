[CmdletBinding()]
param(
  [string]$Python = $env:PYTHON,
  [string]$ChromePath = $env:CHROME_PATH,
  [string]$Node = 'node',
  [string]$Web3dDir = $env:WEB3D_VALIDATE_DIR
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $root
$indexPath = Join-Path $root 'index.html'
$qaLog = Join-Path $root 'tools/qa-run.json'
$pixelLog = Join-Path $root 'tools/pixel-run.json'
$staticLog = Join-Path $root 'tools/static-run.json'
$browserDeskLog = Join-Path $root 'tools/browser-desktop-run.txt'
$browserMobileLog = Join-Path $root 'tools/browser-mobile-run.txt'

if (-not $Python) {
  $dshPython = Join-Path $env:USERPROFILE '.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/python.exe'
  if (Test-Path -LiteralPath $dshPython) { $Python = $dshPython }
  else { $cmd = Get-Command python -ErrorAction SilentlyContinue; if ($cmd) { $Python = $cmd.Source } }
}
if (-not $Python -or -not (Test-Path -LiteralPath $Python)) { throw 'Python not found. Set PYTHON or pass -Python <python.exe>.' }

if (-not $Web3dDir) {
  $candidate = Join-Path $env:USERPROFILE '.dsh/skills/web3d-validate/scripts'
  if (Test-Path -LiteralPath (Join-Path $candidate 'static_check.py')) { $Web3dDir = $candidate }
}
if (-not $Web3dDir -or -not (Test-Path -LiteralPath (Join-Path $Web3dDir 'static_check.py'))) { throw 'web3d-validate scripts not found. Set WEB3D_VALIDATE_DIR or pass -Web3dDir <dir>.' }
$staticCheck = Join-Path $Web3dDir 'static_check.py'
$browserProbe = Join-Path $Web3dDir 'browser_probe.js'

Write-Host '[1/7] build from this checkout...'
& $Node 'build.mjs'
if ($LASTEXITCODE -ne 0) { throw "build failed: $LASTEXITCODE" }
$actualHash = (Get-FileHash -LiteralPath $indexPath -Algorithm SHA256).Hash.ToLowerInvariant()
$declaredHash = ((Get-Content -LiteralPath (Join-Path $root 'index.sha256') -Raw).Trim() -split '\s+')[0]
if ($actualHash -ne $declaredHash) { throw "index.sha256 mismatch: $actualHash vs $declaredHash" }

Write-Host '[2/7] full headless-Chrome QA (writes screenshots/qa-report.json)...'
if ($ChromePath) { & $Node 'tools/qa.mjs' '--chrome' $ChromePath > $qaLog }
else { & $Node 'tools/qa.mjs' > $qaLog }
if ($LASTEXITCODE -ne 0) { Get-Content -LiteralPath $qaLog -Tail 25; throw "qa.mjs failed: $LASTEXITCODE" }
$qa = Get-Content -LiteralPath (Join-Path $root 'screenshots/qa-report.json') -Raw | ConvertFrom-Json
$qaErrors = @($qa.console.pageErrors).Count + @($qa.console.consoleErrors).Count + @($qa.console.logErrors).Count
if ($qaErrors -ne 0) { throw "QA runtime errors=$qaErrors" }

Write-Host '[3/7] pixel report...'
& $Python 'tools/pixel_check.py' > $pixelLog
if ($LASTEXITCODE -ne 0) { Get-Content -LiteralPath $pixelLog -Tail 20; throw "pixel_check failed: $LASTEXITCODE" }
$pixel = Get-Content -LiteralPath (Join-Path $root 'screenshots/pixel-report.json') -Raw | ConvertFrom-Json
if (-not $pixel.ok) { throw 'pixel report not OK' }

Write-Host '[4/7] static single-file checks...'
& $Python $staticCheck '--page' 'index.html' '--json' > $staticLog
if ($LASTEXITCODE -ne 0) { Get-Content -LiteralPath $staticLog -Tail 20; throw "static_check failed: $LASTEXITCODE" }
$staticRaw = Get-Content -LiteralPath $staticLog -Raw -Encoding UTF8
$jsonAt = $staticRaw.LastIndexOf("`n{"); if ($jsonAt -lt 0) { throw 'static_check JSON block not found in stdout' }
$static = $staticRaw.Substring($jsonAt + 1) | ConvertFrom-Json
$static | Add-Member -NotePropertyName page -NotePropertyValue 'index.html' -Force
$static | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $root '_check/static_report.json') -Encoding utf8
if ($static.passed -ne $static.total) { throw "static checks failed: $($static.passed)/$($static.total)" }

Write-Host '[5/7] browser probe desktop 1440...'
if ($ChromePath) { & $Node $browserProbe '--page' $indexPath '--out' (Join-Path $root '_check/desktop') '--settle' '5000' '--browser' $ChromePath > $browserDeskLog }
else { & $Node $browserProbe '--page' $indexPath '--out' (Join-Path $root '_check/desktop') '--settle' '5000' > $browserDeskLog }
if ($LASTEXITCODE -ne 0) { Get-Content -LiteralPath $browserDeskLog -Tail 10; throw "desktop browser probe failed: $LASTEXITCODE" }

Write-Host '[6/7] browser probe mobile 390x844...'
if ($ChromePath) { & $Node $browserProbe '--page' $indexPath '--out' (Join-Path $root '_check/mobile') '--mobile' '390x844' '--mobile-dsf' '3' '--settle' '5000' '--browser' $ChromePath > $browserMobileLog }
else { & $Node $browserProbe '--page' $indexPath '--out' (Join-Path $root '_check/mobile') '--mobile' '390x844' '--mobile-dsf' '3' '--settle' '5000' > $browserMobileLog }
if ($LASTEXITCODE -ne 0) { Get-Content -LiteralPath $browserMobileLog -Tail 10; throw "mobile browser probe failed: $LASTEXITCODE" }
$desktop = Get-Content -LiteralPath (Join-Path $root '_check/desktop/browser_report.json') -Raw | ConvertFrom-Json
$mobile = Get-Content -LiteralPath (Join-Path $root '_check/mobile/browser_report.json') -Raw | ConvertFrom-Json
foreach ($which in @('desktop', 'mobile')) {
  $reportPath = Join-Path $root "_check/$which/browser_report.json"
  $r = Get-Content -LiteralPath $reportPath -Raw | ConvertFrom-Json
  $r.page = 'index.html'; $r.browser = 'Google Chrome'
  $r | ConvertTo-Json -Depth 40 | Set-Content -LiteralPath $reportPath -Encoding utf8
}
if ($desktop.passed -ne $desktop.total -or $mobile.passed -ne $mobile.total) { throw 'browser probe check count not full pass' }

Write-Host '[7/7] synchronize package/GIF/evidence reports and write local verification summary...'
& $Python 'tools/report_sync.py'
if ($LASTEXITCODE -ne 0) { throw "report_sync failed: $LASTEXITCODE" }
$summary = [ordered]@{
  kind = 'local rebuild + QA evidence (not GitHub Pages deployment)'
  generatedAt = (Get-Date).ToString('o')
  checkout = 'current working tree (portable; no absolute path recorded)'
  appVersion = 'v' + ((Get-Content -LiteralPath (Join-Path $root '_check/package_report.json') -Raw | ConvertFrom-Json).appVersion)
  indexBytes = (Get-Item -LiteralPath $indexPath).Length
  indexSha256 = $actualHash
  indexMatchesShaFile = $true
  qa = [ordered]@{ pageErrors = @($qa.console.pageErrors).Count; consoleErrors = @($qa.console.consoleErrors).Count; logErrors = @($qa.console.logErrors).Count; fps = $qa.desktop.telemetry.fps; triangles = $qa.desktop.telemetry.triangles }
  pixel = [ordered]@{ ok = $pixel.ok; screenshots = @($pixel.screenshots.PSObject.Properties).Count }
  static = [ordered]@{ passed = $static.passed; total = $static.total; bytes = $static.bytes }
  browserProbe = [ordered]@{ desktop = "$($desktop.passed)/$($desktop.total)"; mobile = "$($mobile.passed)/$($mobile.total)" }
  artifacts = [ordered]@{ screenshots = 'screenshots/qa-report.json'; package = '_check/package_report.json'; gif = '_check/gif_report.json'; ocProbe = '_check/repro/oc-long-run-v315.json' }
}
$summary | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $root '_check/local-verification.json') -Encoding utf8
Write-Host ("OK | {0} B | {1} | QA errors 0/0/0 | pixel {2} | static {3}/{4} | desktop {5}/{6} | mobile {7}/{8}" -f $summary.indexBytes,$actualHash,$summary.pixel.screenshots,$static.passed,$static.total,$desktop.passed,$desktop.total,$mobile.passed,$mobile.total)
