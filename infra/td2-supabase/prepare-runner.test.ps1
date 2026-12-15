$ErrorActionPreference = 'Stop'
$global:Td2WrongLabelForTest = $false
$global:Td2RunnerFailureForTest = $false
function docker {
    $global:LASTEXITCODE = 0
    $command = $args -join ' '
    if ($command -match '--format') { throw 'Unexpected Docker template' }
    switch -Regex ($command) {
        ' context inspect ' { '[{"Endpoints":{"docker":{"Host":"npipe:////./pipe/dockerDesktopLinuxEngine"}}}]'; break }
        ' image inspect ' { '[{"Os":"linux","Architecture":"amd64"}]'; break }
        ' volume ls ' { 'tripdex-td2-auth-storage_runner-suite'; break }
        ' volume inspect ' {
            $label = if ($global:Td2WrongLabelForTest) { 'wrong' } else { 'linux-amd64' }
            '[{"Name":"tripdex-td2-auth-storage_runner-suite","Labels":{"io.tripdex.td2.runner":"' + $label + '"}}]'
            break
        }
        ' run ' {
            if ($global:Td2WrongLabelForTest) { throw 'Runner launched on invalid label' }
            if ($global:Td2RunnerFailureForTest) {
                $global:LASTEXITCODE = 1
                'PASS node'; 'FAIL chromium CHROMIUM_LAUNCH_FAILED'; 'unfiltered detail'; 'LINUX_RUNNER_NOT_QUALIFIED'; break
            }
            'PASS node'; 'PASS WITH KNOWN DEBT npm-graph'; 'PASS'; break
        }
        default { throw "Unexpected Docker call: $command" }
    }
}
$runner = Join-Path $PSScriptRoot 'prepare-runner.ps1'
$success = @(& $runner -Mode Qualify)
if ('PASS WITH KNOWN DEBT npm-graph' -cnotin $success) { throw 'Known debt diagnostic lost' }
$global:Td2WrongLabelForTest = $true
try {
    & $runner -Mode Qualify
    throw 'Wrong label accepted'
} catch {
    if ($_.Exception.Message -notmatch 'wrong ownership label') { throw }
}
$global:Td2WrongLabelForTest = $false
$global:Td2RunnerFailureForTest = $true
$report = @()
try {
    & $runner -Mode Qualify | ForEach-Object { $report += $_ }
    throw 'Runner failure accepted'
} catch {
    if ($_.Exception.Message -notmatch 'Docker exit 1') { throw }
}
if (($report -join '|') -cne 'PASS node|FAIL chromium CHROMIUM_LAUNCH_FAILED') { throw 'Incorrect diagnostic forwarding' }
'PASS: PowerShell Docker JSON and diagnostic regression tests'
