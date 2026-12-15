import { readFileSync, readdirSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { isFailureDiagnostic } from './failure-diagnostics.mjs'
import { inspectFreshTarget, migratorRole as role } from './fresh-target.mjs'
import { attestTarget, campaignLock as localFile, docker } from './local-target.mjs'
import { stageSources, stageRunnerFile, stageBrowserPackages } from './source-stage.mjs'
import { inspectBrowserTarget } from './browser-target.mjs'
import { storageScenarios } from './storage-cases.mjs'
import { privacyDiagnosticScenarios, privacyRevalidationScenarios, privacyScenarios, privacyStorageLabels, validPrivacyEvidence } from './privacy-cases.mjs'
import { createCampaignLock } from './campaign-lock.mjs'
import { completeCampaign } from './campaign-result.mjs'
import { inspectPrivacyPreflight } from './reconcile-privacy-preflight.mjs'

const here = fileURLToPath(new URL('../', import.meta.url))
const id = randomBytes(6).toString('hex')
const browserOnly = process.argv[2] === '--resume-browser'
const storageOnly = process.argv[2] === '--run-local-storage'
const privilegesOnly = process.argv[2] === '--check-local-privacy-privileges'
const privacyDiagnostics = process.argv[2] === '--diagnose-local-privacy'
const privacyRevalidation = process.argv[2] === '--revalidate-local-privacy'
const privacyOnly = privilegesOnly || privacyDiagnostics || privacyRevalidation || process.argv[2] === '--run-local-privacy'
const privacySelected = privacyDiagnostics ? privacyDiagnosticScenarios
  : privacyRevalidation ? privacyRevalidationScenarios : privacyScenarios
const mediaCampaign = storageOnly || privacyOnly
const initialized = browserOnly || mediaCampaign
const scratch = '/tmp/td2-auth-' + id
const campaignGuard = createCampaignLock(localFile)
const migratorPassword = randomBytes(24).toString('hex')
let phase = 'OPT_IN', lock, runnerExit, sourceRevision, lockReleaseFailed = false, changed = false, clean = false, retired = false, runner, sql, report, freshTarget, browserTarget, privilegeProof

try {
  if (process.argv.length !== 3 || (!browserOnly && !mediaCampaign && process.argv[2] !== '--run-local-auth')) throw Error()
  phase = 'ATTESTATION'
  ;({runner,sql} = attestTarget())
  phase = 'CAMPAIGN_LOCK'
  lock = campaignGuard.acquire()
  if (!initialized) {
    phase = 'FRESH_TARGET'
    freshTarget = inspectFreshTarget(sql)
    if (freshTarget.failures.length) throw Error()
  }
  phase = 'SOURCE_STAGE'
  sourceRevision = stageSources(runner,scratch)
  for (const file of readdirSync(here+'auth-local')) {
    if (!/^(?:campaign|http-cases|browser\.spec|playwright\.config|browser-reporter|browser-runner|failure-diagnostics|web-build|storage-cases|privacy-cases|privacy-fixtures)\.(?:mjs|ts)$/.test(file)) continue
    stageRunnerFile(runner,scratch,file)
  }
  if (!mediaCampaign) stageBrowserPackages(runner,scratch)
  if (initialized) {
    phase = 'INITIALIZED_TARGET'
    browserTarget = inspectBrowserTarget(sql)
    if (browserTarget.failures.length) throw Error()
  }
  phase = 'MAINTENANCE_ROLE'
  changed = true
  const expires = new Date(Date.now()+(privacyOnly ? 45 : 30)*60_000).toISOString()
  sql('tripdex_auth_storage',`BEGIN;
    ${browserTarget?.migrator ? 'ALTER' : 'CREATE'} ROLE ${role} LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION
      PASSWORD '${migratorPassword}' VALID UNTIL '${expires}';
    GRANT td2_auth_app_owner TO ${role} WITH SET TRUE;
    GRANT CONNECT ON DATABASE tripdex_auth_storage TO ${role};
    COMMIT;`)
  phase = 'CAMPAIGN'
  const key = initialized ? undefined
    : /^TD2_JWT_SECRET=([a-f0-9]{64})\r?$/m.exec(readFileSync(here+'.local/compose.env','utf8'))?.[1]
  if (!initialized && !key) throw Error()
  let output
  try {
    output = docker(['exec','-i','-w',scratch,runner,'node','auth-local/campaign.mjs'],
      {input:JSON.stringify({id,migratorPassword,key,browserOnly,storageOnly,privacyOnly,privilegesOnly,privacyDiagnostics,privacyRevalidation}),timeout:(privacyOnly ? 35 : 20)*60_000}).toString()
    runnerExit = 0
  } catch (error) {
    runnerExit = error.status
    if (runnerExit !== 1) throw Error()
    output = String(error.stdout ?? '')
  }
  const lines = output.split(/\r?\n/).filter(line => line.startsWith('TD2_AUTH_RESULT '))
  if (lines.length !== 1) throw Error()
  const candidate = JSON.parse(lines[0].slice('TD2_AUTH_RESULT '.length))
  if (candidate.id !== id || !Array.isArray(candidate.results) || !Array.isArray(candidate.authIds)
      || candidate.authIds.some(authId => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(authId))
      || candidate.results.some(({scenario,status,evidence}) => !/^[A-Z_]{1,48}$/.test(scenario) || !['PASS','FAIL'].includes(status)
        || evidence!==undefined && (!privacyOnly || !validPrivacyEvidence(scenario,evidence)))
      || !/^[A-Z_]{1,48}$/.test(candidate.phase) || typeof candidate.clean !== 'boolean'
      || candidate.failure !== null && !isFailureDiagnostic(candidate.failure)
      || ![null,'OWNER_NOT_CONNECTED','FIXTURE_ACCESS_NOT_GRANTED','CLEANUP_OPERATION_FAILED'].includes(candidate.cleanupFailure)) throw Error()
  if (mediaCampaign && candidate.storageCleanup !== null) {
    const proof = candidate.storageCleanup
    if (!proof || Object.keys(proof).length !== 3 || proof.prefixesVerified !== (privacyOnly ? privacyStorageLabels.filter(label=>privacySelected.includes(label)).length : storageScenarios.length) || proof.objectsRemaining !== 0
      || !Number.isSafeInteger(proof.objectsRemoved) || proof.objectsRemoved < 0) throw Error()
  }
  report = candidate
  phase = 'CLEANUP_PROOF'
  const ids = candidate.authIds.length ? candidate.authIds.map(authId => "'" + authId + "'::uuid").join(',') : 'NULL::uuid'
  const counts = sql('postgres',`BEGIN READ ONLY; SELECT
    (SELECT count(*) FROM auth.users WHERE email IN ('a-${id}@example.com','b-${id}@example.com')) || '|' ||
    (SELECT count(*) FROM auth.sessions WHERE user_id IN (${ids})); ROLLBACK;`)
  clean = report.clean && counts === '0|0' && (privilegesOnly
    ? candidate.authIds.length===0 && candidate.storageCleanup===null
    : candidate.authIds.length===2 && (!mediaCampaign || candidate.storageCleanup!==null))
} catch {
  // Captured subprocess output can contain credentials. Never forward it.
} finally {
  if (changed) {
    try {
      if (sql('tripdex_auth_storage',`BEGIN;
          ALTER ROLE ${role} NOLOGIN PASSWORD NULL;
          REVOKE CONNECT ON DATABASE tripdex_auth_storage FROM ${role};
          REVOKE td2_auth_app_owner FROM ${role};
          COMMIT;
          SELECT EXISTS(SELECT 1 FROM pg_authid WHERE rolname='${role}' AND NOT rolcanlogin AND rolpassword IS NULL);`) === 't') retired = true
    } catch { /* Leave the reconciliation lock; password is short-lived. */ }
  }
  if (privilegesOnly && retired) {
    privilegeProof = inspectPrivacyPreflight(sql)
    clean = clean && privilegeProof.status==='PASS'
  }
  if (lock && (!changed || (clean && retired))) {
    try { campaignGuard.release(lock) } catch {
      clean = false
      lockReleaseFailed = true
      phase = 'CAMPAIGN_LOCK_RELEASE'
    }
  }
}
if (report) console.log(JSON.stringify({scenarios:report.results.map(({scenario,status,evidence})=>({scenario,status,...(evidence ? {evidence} : {})})),
  campaignPhase:report.phase,campaignFailure:report.failure,cleanupFailure:report.cleanupFailure,
  fixturesAbsent:clean,migratorRetired:retired,...(mediaCampaign ? {storageCleanup:report.storageCleanup} : {})}))
const labels = new Set(privilegesOnly ? ['TEST_PRIVILEGES'] : privacyOnly ? privacySelected : storageOnly ? storageScenarios : ['SESSION_SWITCH','LATE_SESSION_RESPONSE'])
if (!initialized) {
  for (const label of ['AUTH_SIGNUP_LOGIN','PROVISION_ONCE','LOCAL_JWT','ABSENT_JWT','INVALID_JWT','EXPIRED_JWT','FOREIGN_SIGNER_JWT','USERNAME_COLLISION']) labels.add(label)
}
const success = completeCampaign(runnerExit,report,labels,clean,retired)
const finalPhase = success ? 'COMPLETE' : report?.failure?.phase
  ?? (phase === 'CLEANUP_PROOF' && clean && retired
    ? runnerExit!==0 ? 'RUNNER_EXIT_NONZERO' : 'RUNNER_REPORT_INCOMPLETE'
    : phase)
console.log(JSON.stringify({status:success ? 'PASS' : 'FAIL',phase:finalPhase,
  ...(sourceRevision ? {sourceRevision} : {}),
  ...(Number.isInteger(runnerExit) ? {runnerExit} : {}),
  ...(privilegeProof ? {privilegeProof} : {}),
  ...(report ? {cleanupProof:clean && retired ? 'PASS' : 'FAIL'} : {}),
  ...(phase === 'FRESH_TARGET' ? {freshTarget} : {}),...(phase === 'INITIALIZED_TARGET' ? {browserTarget} : {}),
  reconciliationRequired:lockReleaseFailed || (phase === 'FRESH_TARGET' && freshTarget?.failures.includes('MIGRATOR_ROLE_PRESENT'))
    || changed && !(clean && retired)}))
if (!success) process.exitCode = 1
