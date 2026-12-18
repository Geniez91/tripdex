[CmdletBinding()]
param(
  [switch]$ApproveReconciliation,
  [switch]$BuildOnly
)

$ErrorActionPreference = 'Stop'
if ($ApproveReconciliation -eq $BuildOnly) { throw 'SELECT_EXACTLY_ONE_RUN_MODE' }

$infra = Split-Path -Parent $PSScriptRoot
Set-Location $infra
$project = 'tripdex-td2-auth-storage'
$lockPath = Join-Path $infra '.local\auth-local.lock'
$stage = 'LOCK_CHECK'
$gatePath = $lockPath + '.gate'
$gateHeld = $false

if ($ApproveReconciliation) {
  & node auth-local/fresh-target.mjs --approve-release-reconciled-lock
  exit $LASTEXITCODE
}

function Get-TargetContainer([string]$service) {
  $result = @(& docker --context desktop-linux compose --project-name $project `
    --env-file .local\compose.env -f compose.yaml ps -q $service 2>$null)
  if ($LASTEXITCODE -ne 0) { throw 'DOCKER_TARGET_LOOKUP_FAILED' }
  $id = ($result -join '').Trim()
  if ($id -notmatch '^[a-f0-9]{12,64}$') { throw 'DOCKER_TARGET_IDENTITY_FAILED' }
  return $id
}

function Get-SafeDiagnostics([string]$output) {
  $knownCodePattern = '\b(?:TS\d{4,5}|P\d{4}|ERR_MODULE_NOT_FOUND|ERR_PACKAGE_PATH_NOT_EXPORTED|ERR_REQUIRE_ESM|ERR_UNKNOWN_FILE_EXTENSION|ERR_UNSUPPORTED_DIR_IMPORT|ELIFECYCLE|ENOENT|ENOSPC|EACCES|EPERM|ECONNRESET|ENOTFOUND|ETIMEDOUT|MODULE_NOT_FOUND)\b'
  $codes = @(
    [regex]::Matches($output, $knownCodePattern) |
      ForEach-Object { $_.Value } |
      Select-Object -Unique
  )
  $locations = @()
  $locationPattern = '(?m)^\s*(?<file>(?:apps/api/)?src/[A-Za-z0-9_./-]+\.ts)(?:\((?<line>\d+),(?<column>\d+)\)|:(?<lineAlt>\d+):(?<columnAlt>\d+)).*?\b(?<code>TS\d{4,5})\b'
  foreach ($match in [regex]::Matches($output, $locationPattern)) {
    $line = if ($match.Groups['line'].Success) { $match.Groups['line'].Value } else { $match.Groups['lineAlt'].Value }
    $column = if ($match.Groups['column'].Success) { $match.Groups['column'].Value } else { $match.Groups['columnAlt'].Value }
    $locations += [ordered]@{
      file = $match.Groups['file'].Value
      line = [int]$line
      column = [int]$column
      code = $match.Groups['code'].Value
    }
    if ($locations.Count -ge 12) { break }
  }
  $missingModules = @()
  $modulePattern = '(?i)Cannot find (?:module|package) ["''](?<specifier>[^"''\r\n]+)["'']'
  foreach ($match in [regex]::Matches($output, $modulePattern)) {
    $specifier = $match.Groups['specifier'].Value
    if ($specifier -match '^[A-Za-z0-9@._/-]{1,120}$' -and $missingModules -notcontains $specifier) {
      $missingModules += $specifier
    }
    if ($missingModules.Count -ge 12) { break }
  }
  $cause = if ($missingModules.Count) { 'TYPESCRIPT_MODULE_RESOLUTION' }
    elseif ($locations.Count) { 'TYPESCRIPT_COMPILE_DIAGNOSTIC' }
    elseif ($codes -contains 'ERR_PACKAGE_PATH_NOT_EXPORTED' -or $codes -contains 'ERR_MODULE_NOT_FOUND' -or $codes -contains 'MODULE_NOT_FOUND') { 'NODE_MODULE_RESOLUTION' }
    elseif ($codes -contains 'ENOENT' -or $codes -contains 'ENOSPC' -or $codes -contains 'EACCES' -or $codes -contains 'EPERM') { 'BUILD_ENVIRONMENT_ERROR' }
    elseif ($codes.Count) { 'BUILD_TOOL_DIAGNOSTIC' }
    else { 'NEST_BUILD_EXIT_WITHOUT_SAFE_DIAGNOSTIC' }
  return [ordered]@{cause = $cause; codes = $codes; locations = $locations; missingModules = $missingModules}
}

try {
  New-Item -ItemType Directory -Path $gatePath -ErrorAction Stop | Out-Null
  $gateHeld = $true
  if (Test-Path -LiteralPath $lockPath) { throw 'LOCK_MUST_BE_RECONCILED_BEFORE_BUILD_ONLY' }

  $stage = 'FRESH_TARGET'
  $freshTarget = @(& node auth-local/fresh-target.mjs --require-fresh)
  if ($LASTEXITCODE -ne 0) {
    $freshTarget | Write-Output
    throw 'FRESH_TARGET_REQUIRED'
  }

  $stage = 'TARGET_LOOKUP'
  $runner = Get-TargetContainer 'runner'

  $stage = 'STAGED_WORKSPACE_CHECK'
  $discover = @'
const fs=require('node:fs'),path=require('node:path');
const candidates=fs.readdirSync('/tmp',{withFileTypes:true})
  .filter(d=>d.isDirectory()&&/^td2-auth-[a-f0-9]{12}$/.test(d.name))
  .map(d=>{
    const root=path.join('/tmp',d.name);
    return {name:d.name,
      rootPackage:fs.existsSync(path.join(root,'package.json')),
      apiPackage:fs.existsSync(path.join(root,'apps/api/package.json')),
      rootModules:fs.existsSync(path.join(root,'node_modules')),
      apiModules:fs.existsSync(path.join(root,'apps/api/node_modules')),
      nestBin:fs.existsSync(path.join(root,'apps/api/node_modules/.bin/nest')),
      nestCli:fs.existsSync(path.join(root,'apps/api/node_modules/@nestjs/cli/bin/nest.js'))};
  });
console.log(JSON.stringify(candidates));
'@
  $workspaceJson = ($discover | & docker --context desktop-linux exec -i $runner node -)
  if ($LASTEXITCODE -ne 0) { throw 'STAGED_WORKSPACE_INSPECTION_FAILED' }
  $workspaces = @(ConvertFrom-Json -InputObject ($workspaceJson -join ''))
  if ($workspaces.Count -ne 1 -or -not $workspaces[0].rootPackage -or -not $workspaces[0].apiPackage `
      -or -not $workspaces[0].rootModules -or -not $workspaces[0].apiModules `
      -or -not $workspaces[0].nestBin -or -not $workspaces[0].nestCli) {
    throw 'STAGED_API_WORKSPACE_NOT_READY'
  }
  $workspace = '/tmp/' + $workspaces[0].name
  $pathOutput = @(& docker --context desktop-linux exec $runner printenv PATH 2>$null)
  if ($LASTEXITCODE -ne 0) { throw 'RUNNER_PATH_LOOKUP_FAILED' }
  $runnerPath = ($pathOutput -join '').Trim()
  if ($runnerPath -notmatch '^[A-Za-z0-9_/:.-]+$') { throw 'RUNNER_PATH_UNSAFE' }

  $stage = 'STAGING_API_DATA_INPUT'
  $repoRoot = Split-Path -Parent (Split-Path -Parent $infra)
  $dataFile = Join-Path $repoRoot 'data\city-map-tiers.json'
  if (-not (Test-Path -LiteralPath $dataFile -PathType Leaf)) { throw 'API_DATA_INPUT_MISSING' }
  $trackedFile = @(& git -C $repoRoot ls-files --error-unmatch -- data/city-map-tiers.json 2>$null)
  if ($LASTEXITCODE -ne 0 -or ($trackedFile -join '').Trim() -ne 'data/city-map-tiers.json') {
    throw 'API_DATA_INPUT_NOT_TRACKED'
  }
  & git -C $repoRoot diff --quiet HEAD -- data/city-map-tiers.json
  if ($LASTEXITCODE -ne 0) { throw 'API_DATA_INPUT_MODIFIED' }
  & docker --context desktop-linux exec $runner mkdir -p ($workspace + '/data') 2>$null
  if ($LASTEXITCODE -ne 0) { throw 'API_DATA_STAGING_FAILED' }
  & docker --context desktop-linux cp $dataFile ($runner + ':' + $workspace + '/data/city-map-tiers.json') 2>$null
  if ($LASTEXITCODE -ne 0) { throw 'API_DATA_STAGING_FAILED' }

  $stage = 'API_BUILD'
  $dockerArgs = @(
    '--context','desktop-linux','exec','-w',$workspace,
    $runner,'/usr/bin/env','-i',"PATH=$runnerPath",'HOME=/tmp','CI=true','NODE_ENV=production',
    'NUXT_TELEMETRY_DISABLED=1','npm_config_offline=true',
    'PRISMA_TELEMETRY_DISABLED=true','CHECKPOINT_DISABLE=1',
    'DOTENV_CONFIG_PATH=/dev/null','DOTENV_CONFIG_QUIET=true',
    'DEV_AUTH_ENABLED=false','npm','run','build','--workspace=api'
  )
  $processInfo = New-Object System.Diagnostics.ProcessStartInfo
  $processInfo.FileName = 'docker'
  $processInfo.Arguments = $dockerArgs -join ' '
  $processInfo.UseShellExecute = $false
  $processInfo.CreateNoWindow = $true
  $processInfo.RedirectStandardOutput = $true
  $processInfo.RedirectStandardError = $true
  $buildProcess = New-Object System.Diagnostics.Process
  $buildProcess.StartInfo = $processInfo
  if (-not $buildProcess.Start()) { throw 'API_BUILD_PROCESS_NOT_STARTED' }
  $stdout = $buildProcess.StandardOutput.ReadToEndAsync()
  $stderr = $buildProcess.StandardError.ReadToEndAsync()
  $buildProcess.WaitForExit()
  $buildOutput = $stdout.GetAwaiter().GetResult() + "`n" + $stderr.GetAwaiter().GetResult()
  $buildExit = $buildProcess.ExitCode
  $stage = 'SAFE_DIAGNOSTIC_FORMAT'
  $diagnostics = Get-SafeDiagnostics $buildOutput
  $status = if ($buildExit -eq 0) { 'PASS' } else { 'FAIL' }
  [ordered]@{
    reconciliation = 'FRESH_TARGET_CONFIRMED'
    lockReleased = $false
    build = [ordered]@{
      command = 'npm run build --workspace=api'
      exitCode = $buildExit
      status = $status
      cause = if ($buildExit -eq 0) { 'NONE' } else { $diagnostics.cause }
      diagnosticCodes = $diagnostics.codes
      locations = $diagnostics.locations
      missingModules = $diagnostics.missingModules
    }
  } | ConvertTo-Json -Depth 5 -Compress
  if ($buildExit -ne 0) { exit 1 }
} catch {
  [ordered]@{status='BLOCKED';stage=$stage;code='RECONCILIATION_OR_BUILD_SETUP_FAILED'} |
    ConvertTo-Json -Compress | Write-Output
  exit 1
} finally {
  if ($gateHeld) { [System.IO.Directory]::Delete($gatePath, $false) }
}
