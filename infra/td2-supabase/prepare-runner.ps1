param(
  [Parameter(Mandatory)]
  [ValidateSet('Prepare', 'Qualify')]
  [string]$Mode,
  [switch]$AllowNpmRegistry
)

$ErrorActionPreference = 'Stop'
if ($Mode -eq 'Prepare' -and -not $AllowNpmRegistry) {
  throw 'Prepare requires explicit registry approval (-AllowNpmRegistry).'
}

$volume = 'tripdex-td2-auth-storage_runner-suite'
$purpose = 'io.tripdex.td2.runner=linux-amd64'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$composePath = Join-Path $PSScriptRoot 'compose.yaml'
$runnerBlock = (Get-Content -LiteralPath $composePath -Raw) -split '(?m)^  runner:\s*\r?$'
if ($runnerBlock.Count -ne 2 -or $runnerBlock[1] -notmatch '(?m)^    image: (mcr\.microsoft\.com/playwright@sha256:[0-9a-f]{64})\s*$') {
  throw 'Pinned runner image not found.'
}
$image = $Matches[1]

function Invoke-Checked {
  param([string]$Program, [string[]]$Arguments)
  $result = & $Program @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)." }
  $result
}

function Invoke-LocalDocker {
  Invoke-Checked 'docker' (@('--context', 'desktop-linux') + $args)
}

function Get-DockerInspection {
  $parsed = (Invoke-LocalDocker @args | Out-String) | ConvertFrom-Json
  $items = @($parsed)
  if ($items.Count -ne 1 -or $null -eq $items[0]) { throw 'Expected one Docker inspection result.' }
  $items[0]
}

if ((Get-DockerInspection context inspect desktop-linux).Endpoints.docker.Host -cne 'npipe:////./pipe/dockerDesktopLinuxEngine') {
  throw 'Docker endpoint is not local Docker Desktop Linux.'
}
$runnerImage = Get-DockerInspection image inspect $image
if ($runnerImage.Os -cne 'linux' -or $runnerImage.Architecture -cne 'amd64') {
  throw 'Pinned Linux AMD64 runner image is not available locally.'
}
$paths = @('package.json', 'package-lock.json', 'apps/api/package.json', 'apps/web/package.json')
Invoke-Checked 'git' (@('-C', $repo, 'diff', '--quiet', 'HEAD', '--') + $paths)
$gitTree = @(Invoke-Checked 'git' (@('-C', $repo, 'ls-tree', 'HEAD', '--') + $paths))
if ($gitTree.Count -ne 4 -or @($gitTree | Where-Object { $_ -notmatch '^100644 blob ' }).Count -ne 0) {
  throw 'Expected four regular tracked manifests.'
}
$lockPath = Join-Path $repo 'package-lock.json'
$lockSha = (Get-FileHash -LiteralPath $lockPath -Algorithm SHA256).Hash.ToLowerInvariant()
$volumes = @(Invoke-LocalDocker volume ls --filter "name=$volume" --quiet)
$common = @('run', '--rm', '--pull=never', '--platform=linux/amd64', '--security-opt=no-new-privileges', '--cap-drop=ALL',
  '--env=HTTP_PROXY=', '--env=HTTPS_PROXY=', '--env=ALL_PROXY=', '--env=NO_PROXY=',
  '--env=http_proxy=', '--env=https_proxy=', '--env=all_proxy=', '--env=no_proxy=')

if ($Mode -eq 'Qualify') {
  if ($volume -cnotin $volumes) { throw 'Dedicated runner volume not found.' }
  $runnerVolume = Get-DockerInspection volume inspect $volume
  if ($runnerVolume.Name -cne $volume -or $runnerVolume.Labels.'io.tripdex.td2.runner' -cne 'linux-amd64') {
    throw 'Dedicated runner volume not found or wrong ownership label.'
  }
  $probe = Join-Path $PSScriptRoot 'runner-check.mjs'
  if ($probe.Contains(',')) { throw 'Mount paths cannot contain commas.' }
  $command = $common + @('--network=none', '--shm-size=1g', '--mount', "type=volume,source=$volume,target=/suite,readonly,volume-nocopy",
    '--mount', "type=bind,source=$probe,target=/runner-check.mjs,readonly", '--entrypoint=node', $image, '/runner-check.mjs', $lockSha)
  $lines = @(& docker --context desktop-linux @command 2>$null)
  $runnerExit = $LASTEXITCODE
  $lines | Where-Object { $_ -cmatch '^(PASS WITH KNOWN DEBT npm-graph|(PASS|FAIL) (node|lockfile|package-versions|npm-graph|sharp|esbuild|rollup|lightningcss|chromium)( [A-Z_]{1,48})?)$' } | Write-Output
  if ($runnerExit -ne 0 -or $lines.Count -lt 1 -or $lines[-1] -cne 'PASS') {
    throw ('Offline runner did not qualify (Docker exit {0}).' -f $runnerExit)
  }
  'PASS: offline Linux runner qualified.'
  return
}

if ($volume -cin $volumes) {
  throw 'Dedicated volume already exists; preserve it and reconcile before preparing again.'
}
$validator = Join-Path $PSScriptRoot 'validate-lock.mjs'
if ((Invoke-Checked 'node' @($validator, $lockPath)) -cne 'PASS') {
  throw 'Lockfile validation did not pass.'
}

$versionCmd = $common + @('--network=none', '--entrypoint=node', $image, '--version')
$versionText = Invoke-LocalDocker @versionCmd
if ($versionText -notmatch '^v(\d+)\.(\d+)\.\d+$') { throw 'Unknown runner Node version.' }
$major = [int]$Matches[1]
$minor = [int]$Matches[2]
if (-not (($major -eq 22 -and $minor -ge 19) -or ($major -eq 24 -and $minor -ge 11) -or $major -ge 26)) {
  throw 'Runner Node version does not satisfy Nuxt 4.5.2.'
}

$stamp = [guid]::NewGuid().ToString('N')
$stage = Join-Path $PSScriptRoot ".local/npm-manifests-$stamp"
$install = Join-Path $PSScriptRoot 'install-deps.sh'
if ($stage.Contains(',') -or $install.Contains(',')) { throw 'Mount paths cannot contain commas.' }
New-Item -ItemType Directory -Path $stage | Out-Null
$archive = Join-Path $stage 'manifests.tar'
Invoke-Checked 'git' (@('-C', $repo, 'archive', '--format=tar', "--output=$archive", 'HEAD', '--') + $paths)
Invoke-Checked 'tar.exe' @('-xf', $archive, '-C', $stage)
Remove-Item -LiteralPath $archive
if ((Get-FileHash -LiteralPath (Join-Path $stage 'package-lock.json')).Hash.ToLowerInvariant() -cne $lockSha) {
  throw 'Exported lockfile differs from the checked file.'
}

Invoke-LocalDocker volume create --label $purpose $volume | Out-Null
$net = Invoke-LocalDocker network create --driver bridge --label $purpose "tripdex-td2-npm-$stamp"
if ($net -notmatch '^[a-f0-9]{64}$') { throw 'Temporary network identity not confirmed.' }
try {
  $command = $common + @("--network=$net", '--mount', "type=volume,source=$volume,target=/suite,volume-nocopy",
    '--mount', "type=bind,source=$stage,target=/manifests,readonly",
    '--mount', "type=bind,source=$install,target=/install-deps.sh,readonly",
    '--entrypoint=/bin/sh', $image, '/install-deps.sh')
  Invoke-LocalDocker @command | Out-Null
  'Prepared Linux dependencies; run Qualify separately without network.'
} finally {
  Invoke-LocalDocker network rm $net | Out-Null
}
