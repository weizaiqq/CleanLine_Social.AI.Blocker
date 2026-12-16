param(
  [Parameter(Mandatory=$true)]
  [ValidatePattern('^\d+\.\d+(?:\.\d+)?$')]
  [string]$Version,

  [string]$Message = "",
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$git = 'C:\Program Files\Git\cmd\git.exe'
if (-not (Test-Path $git)) { $git = 'git' }

$tag = "v$Version"
$commitMsg = if ($Message) { "Release ${tag}: $Message" } else { "Release $tag" }

# 1. Update manifest.json version (preserve UTF-8 without BOM and formatting)
$manifestPath = Join-Path $root 'manifest.json'
$manifestRaw = Get-Content -Raw -Encoding UTF8 $manifestPath
if ($manifestRaw -notmatch '"version"\s*:\s*"[^"]+"') {
  throw 'Cannot find "version" field in manifest.json'
}
$manifestNew = [regex]::Replace($manifestRaw, '("version"\s*:\s*)"[^"]+"', "`$1`"$Version`"", 1)

# 2. Update README.md & 安裝與使用.md heading version
$readmePath = Join-Path $root 'README.md'
$readmeRaw = Get-Content -Raw -Encoding UTF8 $readmePath
$readmeNew = [regex]::Replace($readmeRaw, '(?m)^(# 清流 Cleanline v)\d+\.\d+(?:\.\d+)?', "`${1}$Version", 1)

$guidePath = Join-Path $root '安裝與使用.md'
$guideRaw = Get-Content -Raw -Encoding UTF8 $guidePath
$guideNew = [regex]::Replace($guideRaw, '(?m)^(# 清流 )\d+\.\d+(?:\.\d+)?', "`${1}$Version", 1)

if ($DryRun) {
  Write-Host "[DryRun] Would bump version to $Version, commit '$commitMsg', tag '$tag', and push to origin."
  exit 0
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($manifestPath, $manifestNew, $utf8NoBom)
[System.IO.File]::WriteAllText($readmePath, $readmeNew, $utf8NoBom)
[System.IO.File]::WriteAllText($guidePath, $guideNew, $utf8NoBom)

# 3. Validate manifest JSON syntax
$parsed = Get-Content -Raw -Encoding UTF8 $manifestPath | ConvertFrom-Json
if ($parsed.version -ne $Version) { throw "manifest.json version mismatch: $($parsed.version)" }

# 4. Commit, tag, and push (triggers GitHub Actions Auto Release workflow)
& $git add manifest.json README.md '安裝與使用.md' CHANGELOG.md
& $git add -u
$staged = & $git diff --cached --name-only
if ($staged) {
  & $git commit -m $commitMsg
  if ($LASTEXITCODE -ne 0) { throw 'git commit failed' }
}

& $git tag -fa $tag -m "Cleanline $tag"
if ($LASTEXITCODE -ne 0) { throw 'git tag failed' }

& $git push origin main
if ($LASTEXITCODE -ne 0) { throw 'git push main failed' }

& $git push origin "refs/tags/$tag" --force
if ($LASTEXITCODE -ne 0) { throw "git push tag $tag failed" }

Write-Host ""
Write-Host "Pushed main + $tag! GitHub Actions is now building & publishing Release $tag."
Write-Host "Track progress: https://github.com/weizaiqq/CleanLine_Social.AI.Blocker/actions"
