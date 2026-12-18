import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, existsSync, unlinkSync, rmdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCampaignLock } from './campaign-lock.mjs'

const original = '639000000000000000'
const replacement = '639000000000000001'
const proved = () => ({status:'PASS'})

function setup(t) {
  const folder = mkdtempSync(join(tmpdir(),'tripdex-campaign-lock-'))
  const path = join(folder,'auth-local.lock')
  const processes = new Map([[101,original],[202,replacement]])
  const config = {machine:'test-host',lookup:pid=>processes.get(pid) ?? null}
  const owner = createCampaignLock(path,{...config,pid:101})
  const other = createCampaignLock(path,{...config,pid:202})
  t.after(()=>{
    if (existsSync(path)) unlinkSync(path)
    rmdirSync(folder)
  })
  return {path,processes,owner,other}
}

test('refuses reconciliation while the owning process is active', t => {
  const {path,owner,other} = setup(t)
  const handle = owner.acquire()
  assert.throws(()=>other.reconcile(()=>assert.fail('must not inspect the database')), /CAMPAIGN_ACTIVE/)
  assert.equal(existsSync(path),true)
  owner.release(handle)
})

test('permits a proved recovery after PID reuse, not a release by the replacement process', t => {
  const {path,processes,owner,other} = setup(t)
  const handle = owner.acquire()
  processes.set(101,replacement)
  assert.throws(()=>owner.release(handle), /LOCK_NOT_OWNED/)
  assert.equal(other.reconcile(proved).lockReleased,true)
  assert.equal(existsSync(path),false)
})

test('serializes competing recoveries and campaign starts through the same gate', t => {
  const {path,processes,owner,other} = setup(t)
  owner.acquire()
  processes.delete(101)
  assert.equal(other.reconcile(()=>{
    assert.throws(()=>owner.reconcile(proved),{code:'EEXIST'})
    assert.throws(()=>owner.acquire(),{code:'EEXIST'})
    return proved()
  }).lockReleased,true)
  assert.equal(existsSync(path),false)
})

test('does not release on an incomplete proof', t => {
  const {path,processes,owner,other} = setup(t)
  owner.acquire()
  processes.delete(101)
  assert.equal(other.reconcile(()=>({status:'BLOCKED'})).lockReleased,false)
  assert.equal(existsSync(path),true)
})

test('refuses a legacy empty lock rather than guessing its owner', t => {
  const {path,other} = setup(t)
  writeFileSync(path,'')
  assert.throws(()=>other.reconcile(proved), /LOCK_IDENTITY_UNAVAILABLE/)
  assert.equal(existsSync(path),true)
})

test('refuses ambiguous process lookup', t => {
  const {path,processes,owner,other} = setup(t)
  owner.acquire()
  processes.set(101,undefined)
  const ambiguous = createCampaignLock(path,{machine:'test-host',pid:202,lookup:()=>{throw Error('LOOKUP_FAILED')}})
  assert.throws(()=>ambiguous.reconcile(proved), /LOOKUP_FAILED/)
  assert.equal(existsSync(path),true)
  assert.equal(other.reconcile(proved).lockReleased,true)
})
