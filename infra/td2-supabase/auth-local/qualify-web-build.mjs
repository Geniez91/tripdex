import { randomBytes } from 'node:crypto'
import { attestTarget, docker } from './local-target.mjs'
import { stageRunnerFile, stageSources } from './source-stage.mjs'
import { isFailureDiagnostic } from './failure-diagnostics.mjs'

let phase = 'OPT_IN'
let report
try {
  if (process.argv.length !== 3 || process.argv[2] !== '--build-web-only') throw Error()
  phase = 'ATTESTATION'
  const {runner} = attestTarget()
  phase = 'SOURCE_STAGE'
  const scratch = '/tmp/td2-web-build-' + randomBytes(6).toString('hex')
  stageSources(runner,scratch)
  for (const file of ['web-build.mjs','failure-diagnostics.mjs']) stageRunnerFile(runner,scratch,file)
  phase = 'WEB_BUILD'
  const result = JSON.parse(docker(['exec','-w',scratch,runner,'node','auth-local/web-build.mjs','--build-web-only'],
    {timeout:250_000}).toString())
  if (result.status === 'PASS' && result.artifact === 'apps/web/.output/server/index.mjs') {
    report = {status:'PASS',phase,artifact:result.artifact}
  } else if (result.status === 'FAIL' && isFailureDiagnostic(result.failure) && result.failure.command === 'WEB_BUILD') {
    report = {status:'FAIL',phase,failure:result.failure}
  } else if (result.status === 'FAIL' && result.code === 'WEB_BUILD_ARTIFACT_MISSING') {
    report = {status:'FAIL',phase,code:result.code}
  }
} catch { /* Do not forward process output. */ }
report ??= {status:'BLOCKED',phase}
console.log(JSON.stringify(report))
if (report.status !== 'PASS') process.exitCode = 1
