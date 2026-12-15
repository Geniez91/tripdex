import { readFileSync } from 'node:fs'
import { inspectFreshTarget, canDropResidualRole } from './fresh-target.mjs'

const contract = new URL('../../../apps/api/src/prisma/contract.json',import.meta.url)

export function inspectBrowserTarget(sql) {
  const fresh = inspectFreshTarget(sql)
  const expected = new Set(['PRISMA_CONTRACT_PRESENT','PRISMA_MARKER_PRESENT','PUBLIC_RELATIONS_PRESENT','MIGRATOR_ROLE_PRESENT'])
  const failures = fresh.failures.filter(code => !expected.has(code))
  const migrator = fresh.migrator !== null
  if (migrator && !canDropResidualRole({failures:['MIGRATOR_ROLE_PRESENT'],migrator:fresh.migrator})) {
    failures.push('BROWSER_MIGRATOR_NOT_RETIRED')
  }

  try {
    const {profileHash} = JSON.parse(readFileSync(contract,'utf8'))
    if (!/^[a-f0-9]{64}$/.test(profileHash)) throw Error()
    const result = sql('tripdex_auth_storage',`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
      SELECT count(*)=1 AND bool_and(space='app' AND profile_hash='${profileHash}') IS TRUE
      FROM prisma_contract.marker;
      SELECT NOT EXISTS (SELECT 1 FROM public."user") AND NOT EXISTS (SELECT 1 FROM public.trip)
        AND NOT EXISTS (SELECT 1 FROM public.country) AND NOT EXISTS (SELECT 1 FROM public."tripCountry")
        AND NOT EXISTS (SELECT 1 FROM public."tripCity") AND NOT EXISTS (SELECT 1 FROM public."tripPlace");
      SELECT count(*)=6 AND bool_and(pg_get_userbyid(c.relowner)='td2_auth_app_owner'
        AND (c.relname='country' OR c.relrowsecurity)
        AND NOT has_table_privilege('td2_auth_app_runtime',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) IS TRUE
        AND NOT has_schema_privilege('td2_auth_app_runtime','public','CREATE')
        AND NOT has_schema_privilege('td2_auth_app_runtime','prisma_contract','USAGE,CREATE')
        AND NOT has_table_privilege('td2_auth_app_runtime','prisma_contract.marker','SELECT')
        AND NOT has_database_privilege('td2_auth_app_runtime','postgres','CONNECT')
        AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND policyname IN ('td2_auth_case_read','td2_auth_case_insert'))
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname IN ('user','country','trip','tripCountry','tripCity','tripPlace');
      ROLLBACK;`).split(/\r?\n/)
    if (result.length !== 3 || !result.every(flag => /^[tf]$/.test(flag))) throw Error()
    for (const [index,code] of ['BROWSER_CONTRACT_MARKER_MISMATCH','BROWSER_FIXTURES_PRESENT','BROWSER_PROTECTIONS_MISMATCH'].entries()) {
      if (result[index] !== 't') failures.push(code)
    }
  } catch {
    failures.push('BROWSER_INITIALIZED_TARGET_CHECK_FAILED')
  }
  return {failures,migrator}
}
