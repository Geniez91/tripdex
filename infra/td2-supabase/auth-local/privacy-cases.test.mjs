import assert from 'node:assert/strict'
import { test } from 'node:test'
import { signedDeadline, privacyScenarios, privacyStorageLabels, privacyDiagnosticScenarios, validPrivacyEvidence, storageExpirationReason, verifyBlockedVote, privacyRevalidationScenarios } from './privacy-cases.mjs'

const now = 1_800_000_000
const localUrl = claims => {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
  return new URL('http://gateway:8000/storage/v1/object/sign/trip-covers/test?token=header.'+payload+'.signature')
}

test('reads the real 900-second Storage deadline without changing the clock', () => {
  const url = localUrl({iat:now,exp:now+900})
  assert.equal(signedDeadline(url,now*1000,(now+1)*1000),(now+900)*1000)
})

for (const [label,claims] of [
  ['a shortened TTL',{iat:now,exp:now+5}],
  ['a longer TTL',{iat:now,exp:now+901}],
  ['a stale issue time',{iat:now-120,exp:now+780}],
  ['an absent expiry',{iat:now}],
  ['a nonnumeric expiry',{iat:now,exp:String(now+900)}]
]) {
  test('rejects '+label, () => {
    const url = localUrl(claims)
    assert.throws(()=>signedDeadline(url,now*1000,now*1000))
  })
}

test('declares unique scenarios with explicit Storage cleanup scopes', () => {
  assert.equal(new Set(privacyScenarios).size,privacyScenarios.length)
  assert.equal(new Set(privacyStorageLabels).size,privacyStorageLabels.length)
  assert.ok(privacyStorageLabels.every(label=>privacyScenarios.includes(label)))
})

test('uses the request window when Storage omits the optional issued-at claim', () => {
  const evidence = []
  const deadline = signedDeadline(localUrl({exp:now+900}),now*1000,(now+1)*1000,step=>evidence.push(step))
  assert.equal(deadline,(now+900)*1000)
  assert.deepEqual(evidence,[{stage:'CLAIMS',ttlSeconds:900,issueSkewMs:0,iatPresent:false}])
  assert.throws(()=>signedDeadline(localUrl({exp:now+20}),now*1000,now*1000))
})

test('permits only the two targeted diagnostics and rejects sensitive fields', () => {
  assert.deepEqual(privacyDiagnosticScenarios,['COMMUNITY_AGGREGATES','SIGNED_URL_EXPIRATION'])
  const safe = {stage:'CLAIMS',ttlSeconds:900,issueSkewMs:0,iatPresent:true}
  assert.equal(validPrivacyEvidence('SIGNED_URL_EXPIRATION',[safe]),true)
  assert.equal(validPrivacyEvidence('SIGNED_URL_EXPIRATION',[{...safe,url:'not-for-reporting'}]),false)
  assert.equal(validPrivacyEvidence('SIGNED_URL_EXPIRATION',[{...safe,ttlSeconds:'not-for-reporting'}]),false)
  assert.equal(validPrivacyEvidence('SIGNED_URL_EXPIRATION',[{stage:'SETUP_FAILED',step:'SIGN'}]),true)
  assert.equal(validPrivacyEvidence('OWNER_PRIVATE',[safe]),false)
})

test('recognizes the explicit JOSE expiry claim propagated by Storage', () => {
  const body = {statusCode:'400',code:'InvalidJWT',error:'InvalidJWT',message:'"exp" claim timestamp check failed'}
  assert.equal(storageExpirationReason(400,body),'JWT_EXPIRY_CLAIM')
})

test('recognizes the explicit Storage expiration code', () => {
  const body = {statusCode:'400',code:'ExpiredToken',error:'ExpiredToken',message:'The provided token has expired.'}
  assert.equal(storageExpirationReason(400,body),'EXPIRED_TOKEN')
})

for (const [label,status,body] of [
  ['a generic 400',400,{statusCode:'400',code:'InvalidRequest',message:'The request failed'}],
  ['a generic invalid JWT',400,{statusCode:'400',code:'InvalidJWT',message:'Invalid JWT'}],
  ['a not-yet-valid token',400,{statusCode:'400',code:'InvalidJWT',message:'"nbf" claim timestamp check failed'}],
  ['an invalid exp claim type',400,{statusCode:'400',code:'InvalidJWT',message:'"exp" claim must be a number'}],
  ['an unrelated expiration message',400,{statusCode:'400',code:'InvalidRequest',message:'Expired'}],
  ['an unexpected HTTP status',500,{statusCode:'400',code:'ExpiredToken'}]
]) {
  test('does not classify '+label+' as signed URL expiration', () => {
    assert.equal(storageExpirationReason(status,body),'UNRECOGNIZED')
  })
}

function voteProbe({mutateAfterRefusal=false}={}) {
  const calls = []
  const actor = {appId:'synthetic-voter'}
  let votes = []
  return {
    calls,
    run:()=>verifyBlockedVote({actor,path:'/contest/synthetic',submissionId:'synthetic-submission',
      read:async()=>({votes:structuredClone(votes)}),
      respond:async(path,viewer,status,method,body)=>{
        calls.push([path,status,method])
        assert.equal(viewer,actor)
        if (status===204) votes.push({...body,userId:actor.appId})
        else if (mutateAfterRefusal) votes = []
      },
      block:async()=>{calls.push(['block'])}
    })
  }
}

test('proves voting succeeds on the same endpoint before blocking', async () => {
  const {run,calls} = voteProbe()
  await run()
  assert.deepEqual(calls,[['/contest/synthetic/vote',204,'PUT'],['block'],['/contest/synthetic/vote',400,'PUT']])
})

test('rejects a blocked response that modifies the previously persisted vote', async () => {
  const {run} = voteProbe({mutateAfterRefusal:true})
  await assert.rejects(run)
})

test('excludes the already evidenced 900-second scenario from teardown revalidation', () => {
  assert.deepEqual(privacyRevalidationScenarios,privacyScenarios.filter(label=>label!=='SIGNED_URL_EXPIRATION'))
  assert.ok(privacyRevalidationScenarios.includes('VOTE_REFUSED'))
})
