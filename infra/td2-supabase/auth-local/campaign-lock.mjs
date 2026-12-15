import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { lstatSync, mkdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'

export function windowsProcessStart(pid) {
  if (process.platform!=='win32' || !Number.isSafeInteger(pid) || pid<=0) throw Error('LOCK_IDENTITY_UNAVAILABLE')
  const shell = join(process.env.SystemRoot ?? 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
  const start = execFileSync(shell,['-NoProfile','-NonInteractive','-Command',
    `$ErrorActionPreference='Stop'; (Get-Process -Id ${pid}).StartTime.ToUniversalTime().Ticks.ToString([Globalization.CultureInfo]::InvariantCulture)`
  ],{encoding:'utf8',timeout:10_000,windowsHide:true,stdio:['ignore','pipe','pipe']}).trim()
  if (!/^\d{18}$/.test(start)) throw Error('LOCK_IDENTITY_UNAVAILABLE')
  return start
}

function processStart(pid) {
  try {
    process.kill(pid,0)
  } catch (error) {
    if (error.code==='ESRCH') return null
    throw Error('LOCK_IDENTITY_UNAVAILABLE')
  }
  return windowsProcessStart(pid)
}

export function createCampaignLock(path,{lookup=processStart,machine=hostname(),pid=process.pid}={}) {
  const gate = path+'.gate'
  function serialize(act) {
    // All lock writers and reconcilers share this gate. A stale gate is not broken automatically.
    mkdirSync(gate,{mode:0o700})
    try { return act() } finally { rmdirSync(gate) }
  }
  function read() {
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.nlink!==1 || stat.size<1 || stat.size>512) throw Error('LOCK_IDENTITY_UNAVAILABLE')
    const raw = readFileSync(path,'utf8')
    const owner = JSON.parse(raw)
    if (Object.keys(owner ?? {}).sort().join(',')!=='machine,nonce,pid,started'
        || owner.machine!==machine || !Number.isSafeInteger(owner.pid) || owner.pid<=0
        || typeof owner.started!=='string' || !/^\d{18}$/.test(owner.started)
        || typeof owner.nonce!=='string' || !/^[a-f0-9]{32}$/.test(owner.nonce)) {
      throw Error('LOCK_IDENTITY_UNAVAILABLE')
    }
    return {owner,raw,stat}
  }
  function recheck(initial) {
    const current = read()
    if (current.raw!==initial.raw || current.stat.dev!==initial.stat.dev || current.stat.ino!==initial.stat.ino
        || current.stat.ctimeMs!==initial.stat.ctimeMs) throw Error('LOCK_IDENTITY_CHANGED')
  }
  function assertInactive(owner) {
    const start = lookup(owner.pid)
    if (start===owner.started) throw Error('CAMPAIGN_ACTIVE')
    if (start!==null && (typeof start!=='string' || !/^\d{18}$/.test(start))) throw Error('LOCK_IDENTITY_UNAVAILABLE')
  }
  function acquireInsideGate() {
    const started = lookup(pid)
    if (!/^\d{18}$/.test(started ?? '')) throw Error('LOCK_IDENTITY_UNAVAILABLE')
    const owner = {machine,pid,started,nonce:randomBytes(16).toString('hex')}
    writeFileSync(path,JSON.stringify(owner),{flag:'wx',mode:0o600})
    return owner
  }
  function reconcile(act,{release=report=>report.status==='PASS'}={}) {
    return serialize(()=>{
      const initial = read()
      assertInactive(initial.owner)
      const report = act()
      recheck(initial)
      assertInactive(initial.owner)
      const lockReleased = release(report)
      if (lockReleased) unlinkSync(path)
      return {...report,lockReleased}
    })
  }
  return {
    acquire:()=>serialize(acquireInsideGate),
    release:owner=>serialize(()=>{
      const current = read()
      if (current.raw!==JSON.stringify(owner) || owner.pid!==pid || lookup(pid)!==owner.started) {
        throw Error('LOCK_NOT_OWNED')
      }
      unlinkSync(path)
    }),
    reconcile,
    withInactiveOrNew:act=>serialize(()=>{
      let original
      try { original = read() } catch (error) {
        if (error.code!=='ENOENT') throw error
      }
      if (original) assertInactive(original.owner)
      else acquireInsideGate()
      const current = original ?? read()
      const report = act()
      recheck(current)
      if (original) assertInactive(current.owner)
      if (!original && report.releaseNewLock) unlinkSync(path)
      return report.result
    })
  }
}
