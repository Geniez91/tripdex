import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { canDropResidualRole, inspectFreshTarget, reconcileRetainedLock } from './fresh-target.mjs'

const roleChecks = {
  loginDisabled:true,
  passwordAbsent:true,
  privilegedAttributesAbsent:true,
  membershipsAbsent:true,
  ownedObjectsAbsent:true,
  aclDependenciesAbsent:true,
  otherDependenciesAbsent:true,
  connectToEnabledDatabasesAbsent:true,
  roleSettingsAbsent:true,
  activeSessionsAbsent:true
}
const authChecks = {AUTH_TARGET_IDENTITY_MISMATCH:true, AUTH_USERS_PRESENT:true, AUTH_SESSIONS_PRESENT:true}
const appChecks = {
  APP_TARGET_IDENTITY_MISMATCH:true,
  APP_DATABASE_OWNER_MISMATCH:true,
  APP_CONNECTIONS_DISABLED:true,
  PRISMA_CONTRACT_PRESENT:true,
  PRISMA_MARKER_PRESENT:true,
  PUBLIC_RELATIONS_PRESENT:true,
  RUNTIME_ROLE_MISSING:true,
  RUNTIME_ROLE_ATTRIBUTES_INVALID:true,
  RUNTIME_ROLE_MEMBERSHIP_PRESENT:true
}

function inspect({auth = authChecks, app = appChecks, migrator = null} = {}) {
  const calls = []
  const result = inspectFreshTarget((database, query) => {
    calls.push({database,query})
    const state = database === 'postgres' ? auth : query.includes('pg_shdepend') ? migrator : app
    if (state instanceof Error) throw state
    return JSON.stringify(state)
  })
  assert.deepEqual(calls.map(call => call.database), ['postgres','tripdex_auth_storage','tripdex_auth_storage'])
  for (const {query} of calls) {
    assert.match(query, /^BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;/)
    assert.match(query, /ROLLBACK;$/)
  }
  return result
}

test('accepts a fresh target and refuses removal if the migrator is absent', () => {
  const state = inspect()
  assert.deepEqual(state, {failures:[], migrator:null})
  assert.equal(canDropResidualRole(state), false)
})

test('preserves the retained lock until all freshness checks pass', t => {
  const folder = mkdtempSync(join(tmpdir(),'tripdex-td2-fresh-target-'))
  const lock = join(folder,'auth-local.lock')
  t.after(() => {
    if (existsSync(lock)) unlinkSync(lock)
    rmdirSync(folder)
  })
  writeFileSync(lock,JSON.stringify({machine:'test-host',pid:101,started:'639000000000000000',nonce:'a'.repeat(32)}))
  const lockOptions = {machine:'test-host',lookup:()=>null}
  let migrator = roleChecks
  const sql = (database,query) => JSON.stringify(
    database === 'postgres' ? authChecks : query.includes('pg_shdepend') ? migrator : appChecks)

  assert.deepEqual(reconcileRetainedLock(sql,lock,lockOptions).failures,['MIGRATOR_ROLE_PRESENT'])
  assert.equal(existsSync(lock),true)
  migrator = null
  assert.equal(reconcileRetainedLock(sql,lock,lockOptions).status,'PASS')
  assert.equal(existsSync(lock),false)
})

test('reports even a fully retired migrator as a blocker and only it is eligible for removal', () => {
  const state = inspect({migrator:roleChecks})
  assert.deepEqual(state, {failures:['MIGRATOR_ROLE_PRESENT'], migrator:roleChecks})
  assert.equal(canDropResidualRole(state), true)
})

test('reports concurrent Auth and application blockers without short-circuiting', () => {
  const state = inspect({
    auth:{...authChecks, AUTH_USERS_PRESENT:false, AUTH_SESSIONS_PRESENT:false},
    app:{...appChecks, PRISMA_CONTRACT_PRESENT:false, PRISMA_MARKER_PRESENT:false, RUNTIME_ROLE_MEMBERSHIP_PRESENT:false},
    migrator:roleChecks
  })
  assert.deepEqual(state.failures, [
    'AUTH_USERS_PRESENT','AUTH_SESSIONS_PRESENT','PRISMA_CONTRACT_PRESENT',
    'PRISMA_MARKER_PRESENT','RUNTIME_ROLE_MEMBERSHIP_PRESENT','MIGRATOR_ROLE_PRESENT'
  ])
  assert.equal(canDropResidualRole(state), false)
})

test('refuses removal if any retiring condition fails', () => {
  for (const check of Object.keys(roleChecks)) {
    const state = inspect({migrator:{...roleChecks, [check]:false}})
    assert.deepEqual(state.failures, ['MIGRATOR_ROLE_PRESENT'])
    assert.equal(state.migrator[check], false)
    assert.equal(canDropResidualRole(state), false, check)
  }
})

test('fails closed on query errors, missing fields and unexpected output', () => {
  const state = inspect({auth:new Error('private stderr'), app:{}, migrator:{...roleChecks, unexpected:'private SQL output'}})
  assert.deepEqual(state, {failures:['AUTH_CHECK_FAILED','APP_CHECK_FAILED','MIGRATOR_CHECK_FAILED']})
  assert.equal(canDropResidualRole(state), false)
})
