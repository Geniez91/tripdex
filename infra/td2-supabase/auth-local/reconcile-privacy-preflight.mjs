import { fileURLToPath } from 'node:url'
import { createCampaignLock } from './campaign-lock.mjs'
import { attestTarget, campaignLock } from './local-target.mjs'
import { inspectBrowserTarget } from './browser-target.mjs'
import { privacyPrivilegeIssue, privacyPrivilegeQuery } from './privacy-fixtures.mjs'

export function inspectPrivacyPreflight(sql) {
  const failures = []
  let runtime, initialized
  try {
    const baseline = inspectBrowserTarget(sql)
    initialized = baseline.migrator && baseline.failures.length===0
    failures.push(...baseline.failures)
    if (!baseline.migrator) failures.push('MIGRATOR_RETIREMENT_NOT_PROVEN')
  } catch {
    failures.push('INITIALIZED_TARGET_CHECK_FAILED')
  }
  try {
    const result = JSON.parse(sql('tripdex_auth_storage',`
      BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
      SELECT row_to_json(state) FROM (${privacyPrivilegeQuery.trim().replace(/;$/, '')}) AS state;
      ROLLBACK;`))
    runtime = Object.fromEntries(['relations','rls','privileges','policies'].map(name=>[name,result?.[name]===true]))
    const issue = privacyPrivilegeIssue(runtime)
    if (issue) failures.push(issue)
  } catch {
    failures.push('PRIVILEGE_BASELINE_CHECK_FAILED')
  }
  try {
    if (sql('tripdex_auth_storage',`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
      SELECT NOT EXISTS (SELECT 1 FROM public.relationship)
        AND NOT EXISTS (SELECT 1 FROM public."userBlock")
        AND NOT EXISTS (SELECT 1 FROM public."photoContest")
        AND NOT EXISTS (SELECT 1 FROM public."photoContestSubmission")
        AND NOT EXISTS (SELECT 1 FROM public."photoContestVote")
        AND NOT EXISTS (SELECT 1 FROM pg_stat_activity WHERE usename IN
          ('td2_auth_case_migrator','td2_auth_app_runtime'));
      ROLLBACK;`)!=='t') failures.push('APPLICATION_RESIDUE')
  } catch {
    failures.push('APPLICATION_RESIDUE_CHECK_FAILED')
  }
  try {
    if (sql('postgres',`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
      SELECT EXISTS (SELECT 1 FROM storage.buckets WHERE id='trip-covers' AND NOT public)
        AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='trip-covers');
      ROLLBACK;`)!=='t') failures.push('STORAGE_BASELINE_MISMATCH')
  } catch {
    failures.push('STORAGE_BASELINE_CHECK_FAILED')
  }
  return {status:initialized && failures.length===0 ? 'PASS' : 'BLOCKED',failures,...(runtime ? {runtime} : {})}
}

function main() {
  const mode = process.argv[2]
  let phase = 'OPT_IN'
  try {
    if (process.argv.length!==3 || !['--verify-only','--approve-release-empty-lock'].includes(mode)) throw Error()
    phase = 'ATTESTATION'
    const {sql} = attestTarget()
    phase = 'LOCK_IDENTITY'
    const report = createCampaignLock(campaignLock).reconcile(()=>{
      phase = 'RESIDUAL_PROOF'
      const proof = inspectPrivacyPreflight(sql)
      return proof.status==='PASS' ? {...proof,proof:'EMPTY_INITIALIZED_TARGET'} : proof
    },{release:proof=>mode==='--approve-release-empty-lock' && proof.status==='PASS'})
    console.log(JSON.stringify(report))
    if (report.status!=='PASS') process.exitCode = 1
  } catch {
    console.log(JSON.stringify({status:'BLOCKED',phase}))
    process.exitCode = 1
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase()===process.argv[1].toLowerCase()) main()
