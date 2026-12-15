import assert from 'node:assert/strict'
import { test } from 'node:test'
import { baseRuntimePrivilegeIssue, privacyFixtures, privacyPrivilegeIssue, validPrivacyRuntime } from './privacy-fixtures.mjs'

const baseline = {relations:true,rls:true,privileges:true,policies:true}

test('accepts the expected baseline', () => {
  assert.equal(privacyPrivilegeIssue(baseline),null)
})

for (const [field,code] of [
  ['relations','PRIVACY_RELATIONS_MISMATCH'], ['rls','PRIVACY_RLS_MISMATCH'],
  ['privileges','PRIVACY_RUNTIME_GRANTS_PRESENT'], ['policies','PRIVACY_POLICIES_PRESENT']
]) {
  test('refuses a failed or missing '+field+' proof', () => {
    const incomplete = {...baseline}
    delete incomplete[field]
    assert.equal(privacyPrivilegeIssue({...baseline,[field]:false}), code)
    assert.equal(privacyPrivilegeIssue(incomplete), code)
  })
}

test('adds temporary RLS before allowing a contest lock and restores it last', async () => {
  const calls = []
  const owner = {query:async sql => { calls.push(sql); return {rows:[{absent:true}]} }}
  const fixture = privacyFixtures({owner,accounts:[{email:'a-abcdef012345@example.com'},
    {email:'b-abcdef012345@example.com'}],contestIds:['00000000-0000-0000-0000-000000000001']})
  await fixture.grant()
  await fixture.cleanup()
  const position = pattern => calls.findIndex(sql=>pattern.test(sql))
  const steps = [/photoContest" ENABLE ROW LEVEL/,/GRANT SELECT, UPDATE \(id\) ON public\."photoContest"/,
    /REVOKE SELECT, UPDATE \(id\) ON public\."photoContest"/,/photoContest" DISABLE ROW LEVEL/].map(position)
  assert.ok(steps.every(index=>index>=0))
  assert.deepEqual(steps, [...steps].sort((a,b)=>a-b))
})

test('rejects a missing, duplicated or unsafe runtime ACL proof', () => {
  const valid = ['user','trip','relationship','userBlock','photoContest','photoContestSubmission','photoContestVote','city']
    .map(name=>({name,safe:true}))
  assert.equal(validPrivacyRuntime(valid),true)
  assert.equal(validPrivacyRuntime(valid.slice(1)),false)
  assert.equal(validPrivacyRuntime([...valid.slice(1),valid[1]]),false)
  assert.equal(validPrivacyRuntime([{...valid[0],safe:false},...valid.slice(1)]),false)
})

test('privilege-only cleanup does not issue fixture DELETEs', async () => {
  const calls = []
  const owner = {query:async sql => { calls.push(sql); return {rows:[{absent:true}]} }}
  const fixture = privacyFixtures({owner,accounts:[{email:'a-abcdef012345@example.com'},
    {email:'b-abcdef012345@example.com'}],contestIds:['00000000-0000-0000-0000-000000000001']})
  await fixture.cleanup({removeFixtures:false})
  assert.ok(calls.some(sql=>sql.includes('REVOKE')))
  assert.ok(!calls.some(sql=>/DELETE FROM/.test(sql)))
})

test('Auth has no submission SELECT while Storage and Privacy both require it', () => {
  for (const [storageOnly,privacyOnly] of [[false,false],[true,false],[false,true]]) {
    const mode = {storageOnly,privacyOnly}
    const expected = storageOnly || privacyOnly
    assert.equal(baseRuntimePrivilegeIssue({minimal:true,submission_select:expected},mode),null)
    assert.equal(baseRuntimePrivilegeIssue({minimal:true,submission_select:!expected},mode),'RUNTIME_SUBMISSION_SELECT_MISMATCH')
  }
})
