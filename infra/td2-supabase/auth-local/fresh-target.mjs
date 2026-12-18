import { createCampaignLock } from './campaign-lock.mjs'
import { fileURLToPath } from 'node:url'
import { attestTarget, campaignLock } from './local-target.mjs'

const authDb = 'postgres'
const appDb = 'tripdex_auth_storage'
export const migratorRole = 'td2_auth_case_migrator'

const identity = name => `current_database() = '${name}' AND session_user = 'supabase_admin' AND current_user = 'supabase_admin'`
const authChecks = {
  AUTH_TARGET_IDENTITY_MISMATCH: identity(authDb),
  AUTH_USERS_PRESENT: 'NOT EXISTS (SELECT 1 FROM auth.users)',
  AUTH_SESSIONS_PRESENT: 'NOT EXISTS (SELECT 1 FROM auth.sessions)'
}
const appChecks = {
  APP_TARGET_IDENTITY_MISMATCH: identity(appDb),
  APP_DATABASE_OWNER_MISMATCH: `EXISTS (SELECT 1 FROM pg_database
    WHERE datname=current_database() AND pg_get_userbyid(datdba)='td2_auth_app_owner')`,
  APP_CONNECTIONS_DISABLED: 'EXISTS (SELECT 1 FROM pg_database WHERE datname=current_database() AND datallowconn)',
  PRISMA_CONTRACT_PRESENT: "to_regnamespace('prisma_contract') IS NULL",
  PRISMA_MARKER_PRESENT: "to_regclass('prisma_contract.marker') IS NULL",
  PUBLIC_RELATIONS_PRESENT: `NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f'))`,
  RUNTIME_ROLE_MISSING: "EXISTS (SELECT 1 FROM pg_roles WHERE rolname='td2_auth_app_runtime')",
  RUNTIME_ROLE_ATTRIBUTES_INVALID: `NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='td2_auth_app_runtime'
    AND (NOT rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))`,
  RUNTIME_ROLE_MEMBERSHIP_PRESENT: `NOT EXISTS (SELECT 1 FROM pg_auth_members m
    JOIN pg_roles r ON r.oid=m.member WHERE r.rolname='td2_auth_app_runtime')`
}
const roleChecks = {
  loginDisabled: 'NOT rolcanlogin',
  passwordAbsent: 'rolpassword IS NULL',
  privilegedAttributesAbsent: 'NOT (rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)',
  membershipsAbsent: 'NOT EXISTS (SELECT 1 FROM pg_auth_members WHERE r.oid IN (member,roleid,grantor))',
  ownedObjectsAbsent: "NOT EXISTS (SELECT 1 FROM dependencies WHERE deptype='o')",
  aclDependenciesAbsent: "NOT EXISTS (SELECT 1 FROM dependencies WHERE deptype IN ('a','i'))",
  otherDependenciesAbsent: "NOT EXISTS (SELECT 1 FROM dependencies WHERE deptype NOT IN ('o','a','i'))",
  connectToEnabledDatabasesAbsent: "NOT EXISTS (SELECT 1 FROM pg_database WHERE datallowconn AND has_database_privilege(r.oid,oid,'CONNECT'))",
  roleSettingsAbsent: 'NOT EXISTS (SELECT 1 FROM pg_db_role_setting WHERE setrole=r.oid)',
  activeSessionsAbsent: 'NOT EXISTS (SELECT 1 FROM pg_stat_activity WHERE usesysid=r.oid)'
}
const roleSource = `WITH residual AS (
  SELECT * FROM pg_authid WHERE rolname='${migratorRole}'
), dependencies AS (
  SELECT d.deptype FROM pg_shdepend d JOIN residual r ON r.oid=d.refobjid
  WHERE d.refclassid='pg_authid'::regclass
)`
const allChecks = checks => Object.values(checks).map(check => `(${check}) IS TRUE`).join(' AND ')
const checkJson = checks => 'json_build_object(' + Object.entries(checks)
  .map(([key,check]) => `'${key}', (${check}) IS TRUE`).join(', ') + ')'
const roleStateSql = `${roleSource}
  SELECT COALESCE((SELECT ${checkJson(roleChecks)} FROM residual r), 'null'::json);`

function readChecks(sql, database, label, query, checks, nullable = false) {
  const code = label + '_CHECK_FAILED'
  try {
    const result = JSON.parse(sql(database, `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; ${query} ROLLBACK;`))
    if (result === null && nullable) return {result}
    const keys = Object.keys(checks)
    if (result && Object.keys(result).length === keys.length && keys.every(key => typeof result[key] === 'boolean')) {
      return {result}
    }
  } catch { /* Report only the fixed code. SQL diagnostics can contain sensitive data. */ }
  return {code}
}

export function inspectFreshTarget(sql) {
  const auth = readChecks(sql, authDb, 'AUTH', `SELECT ${checkJson(authChecks)};`, authChecks)
  const app = readChecks(sql, appDb, 'APP', `SELECT ${checkJson(appChecks)};`, appChecks)
  const role = readChecks(sql, appDb, 'MIGRATOR', roleStateSql, roleChecks, true)
  const failures = [auth, app].flatMap(({result,code}) => code ? [code]
    : Object.keys(result).filter(key => !result[key]))
  if (role.code) failures.push(role.code)
  else if (role.result !== null) failures.push('MIGRATOR_ROLE_PRESENT')
  return {failures, ...(role.code ? {} : {migrator:role.result})}
}

export function canDropResidualRole(state) {
  return state.failures.length === 1 && state.failures[0] === 'MIGRATOR_ROLE_PRESENT'
    && state.migrator != null && Object.keys(roleChecks).every(key => state.migrator[key] === true)
}

const dropRoleSql = `BEGIN;
DO $td2$
BEGIN
  IF NOT (${allChecks(appChecks)}) OR NOT EXISTS (
    ${roleSource}
    SELECT 1 FROM residual r WHERE ${allChecks(roleChecks)}
  ) THEN
    RAISE EXCEPTION 'TD2_RESIDUAL_ROLE_DROP_REFUSED';
  END IF;
  DROP ROLE ${migratorRole};
END
$td2$;
COMMIT;`

function dropResidualRole(sql) {
  return createCampaignLock(campaignLock).withInactiveOrNew(()=>{
    const before = inspectFreshTarget(sql)
    if (!canDropResidualRole(before)) {
      return {result:{status:'BLOCKED',phase:'DROP_PREFLIGHT',...before},releaseNewLock:true}
    }
    sql(appDb,dropRoleSql)
    const after = inspectFreshTarget(sql)
    const releaseNewLock = after.failures.length===0
    return {result:{status:releaseNewLock ? 'PASS' : 'BLOCKED',phase:'DROP_READBACK',...after},releaseNewLock}
  })
}

export function reconcileRetainedLock(sql, lockPath = campaignLock, lockOptions) {
  return createCampaignLock(lockPath,lockOptions).reconcile(()=>{
    const state = inspectFreshTarget(sql)
    return state.failures.length ? {status:'BLOCKED',phase:'FRESH_TARGET',...state}
      : {status:'PASS',phase:'RECONCILIATION_LOCK_RELEASE',...state}
  })
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  const mode = process.argv[2]
  let phase = 'MODE'
  let report
  try {
    if (process.argv.length !== 3 || !['--inspect','--require-fresh','--approve-drop-residual-role',
      '--approve-release-reconciled-lock'].includes(mode)) throw Error()
    phase = 'ATTESTATION'
    const {sql} = attestTarget()
    phase = 'FRESH_TARGET'
    if (mode === '--approve-drop-residual-role') {
      phase = 'DROP_RESIDUAL_ROLE'
      report = dropResidualRole(sql)
    } else if (mode === '--approve-release-reconciled-lock') {
      phase = 'RECONCILIATION_LOCK_RELEASE'
      report = reconcileRetainedLock(sql)
    } else {
      const state = inspectFreshTarget(sql)
      report = {status:state.failures.length ? 'BLOCKED' : 'PASS', phase, ...state}
    }
  } catch {
    report = {status:'BLOCKED', phase}
  }
  console.log(JSON.stringify(report))
  if (report.status !== 'PASS') process.exitCode = 1
}
