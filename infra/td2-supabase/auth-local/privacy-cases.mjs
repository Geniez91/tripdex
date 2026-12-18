import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { createRequire } from 'node:module'
import { verify } from './http-cases.mjs'
import { checkedSignedUrl } from './storage-cases.mjs'

const require = createRequire(import.meta.url)
const ttl = 900
export const privacyScenarios = [
  'SIGNED_URL_EXPIRATION', 'SIGNED_URL_RESIDUAL', 'OWNER_PRIVATE', 'ANONYMOUS_PUBLIC',
  'ACCEPTED_FRIEND', 'PENDING_FRIEND', 'PROFILE_CEILING', 'FUTURE_UTC',
  'OWNER_BLOCKS', 'VIEWER_BLOCKS', 'PROFILE_REVOKED', 'TRIP_REVOKED',
  'FRIENDSHIP_REVOKED', 'PUBLIC_PROJECTIONS', 'COMMUNITY_AGGREGATES',
  'CONTEST_PROJECTION', 'VOTE_REFUSED', 'SUBMISSION_REFUSED'
]
export const privacyRevalidationScenarios = privacyScenarios.filter(label=>label!=='SIGNED_URL_EXPIRATION')
export const privacyDiagnosticScenarios = ['COMMUNITY_AGGREGATES','SIGNED_URL_EXPIRATION']
export const privacyStorageLabels = ['SIGNED_URL_EXPIRATION','SIGNED_URL_RESIDUAL',
  'PROFILE_REVOKED','TRIP_REVOKED','FRIENDSHIP_REVOKED','FUTURE_UTC','CONTEST_PROJECTION','VOTE_REFUSED','SUBMISSION_REFUSED']

async function request(path, actor, method = 'GET', body) {
  verify(path.startsWith('/') && !path.startsWith('//'))
  const headers = actor ? {authorization:'Bearer '+actor.token} : {}
  if (body && !(body instanceof FormData)) {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(body)
  }
  return fetch('http://localhost:3001'+path,{method,headers,body,redirect:'error',signal:AbortSignal.timeout(10_000)})
}

const evidenceFields = {
  COMMUNITY_AGGREGATES: {
    BEFORE:['httpStatus','expected','expectedPublicCount','travelers','subjectVisible','witnessVisible','publicCount','startedCount'],
    AFTER:['httpStatus','expected','expectedPublicCount','travelers','subjectVisible','witnessVisible','publicCount','startedCount']
  },
  SIGNED_URL_EXPIRATION: {
    CLAIMS:['ttlSeconds','issueSkewMs','iatPresent'],
    BEFORE:['httpStatus','clockSkewMs','requestFromExpiryMs','ageSeconds','redirect','matchesContent'],
    AFTER:['httpStatus','clockSkewMs','requestFromExpiryMs','ageSeconds','redirect','expirationResponse','expirationReason'],
    SETUP_FAILED:['step'], PROBE_FAILED:[]
  }
}

export function validPrivacyEvidence(scenario,evidence) {
  return Array.isArray(evidence) && evidence.length<=5 && evidence.every(step=>{
    if (!step || typeof step!=='object' || !Object.hasOwn(evidenceFields,scenario)) return false
    const stages = evidenceFields[scenario]
    if (!Object.hasOwn(stages,step.stage)) return false
    const fields = stages[step.stage]
    return Object.keys(step).length===fields.length+1 && fields.every(field=>{
      const value = step[field]
      if (field==='expirationReason') return ['EXPIRED_TOKEN','JWT_EXPIRY_CLAIM','UNRECOGNIZED'].includes(value)
      if (field==='step') return ['MAKE_PUBLIC','UPLOAD','SIGN','READ_BEFORE','REVOKE'].includes(value)
      return typeof value==='boolean' || value===null
        || Number.isSafeInteger(value) && Math.abs(value)<=86_400_000
    })
  })
}

export function signedDeadline(url, started, received, observe=()=>{}) {
  const segments = url.searchParams.get('token')?.split('.')
  verify(segments?.length===3)
  const {exp,iat} = JSON.parse(Buffer.from(segments[1],'base64url').toString('utf8'))
  const safeNumber = n => Number.isSafeInteger(n) && Math.abs(n)<=86_400_000 ? n : null
  const iatPresent = iat!==undefined
  const issued = iatPresent ? iat : exp-ttl
  const ttlSeconds = iatPresent ? safeNumber(exp-iat) : safeNumber(exp-Math.floor(started/1000))
  const issueSkewMs = safeNumber(issued*1000-started)
  observe({stage:'CLAIMS',ttlSeconds,issueSkewMs,iatPresent})
  verify(Number.isSafeInteger(exp) && Number.isSafeInteger(issued) && exp-issued===ttl
    && issued>=Math.floor(started/1000)-2 && issued<=Math.ceil(received/1000)+2)
  return exp * 1000
}

// Storage v1.98.7 serializes the backend code and the verifier's original message.
export function storageExpirationReason(status,body) {
  if (status===400 && body?.statusCode==='400') {
    if (body.code==='ExpiredToken') return 'EXPIRED_TOKEN'
    if (body.code==='InvalidJWT' && body.message==='"exp" claim timestamp check failed') return 'JWT_EXPIRY_CLAIM'
  }
  return 'UNRECOGNIZED'
}

export async function verifyBlockedVote({actor,path,submissionId,read,respond,block}) {
  await respond(path+'/vote',actor,204,'PUT',{submissionId})
  const persisted = await read()
  verify(persisted.votes.length===1 && persisted.votes[0].submissionId===submissionId
    && persisted.votes[0].userId===actor.appId)
  await block()
  const before = await read()
  verify(JSON.stringify(before)===JSON.stringify(persisted))
  await respond(path+'/vote',actor,400,'PUT',{submissionId})
  verify(JSON.stringify(await read())===JSON.stringify(before))
}

export async function privacySuite({a,b,owner,trips,witnessTrip,contests,country,record,clearPair,selected=privacyScenarios}) {
  const image = await require('sharp')({create:{width:1,height:1,channels:3,background:'#369'}}).png().toBuffer()
  const profile = '/profiles/'+a.username
  const feed = '/community/activity'
  const explorer = '/community/countries/ZZZ'
  const shared = id => '/me/activity/friends/'+id
  const outcomes = []
  const evidence = new Map(privacyDiagnosticScenarios.map(label=>[label,[]]))
  const observe = (label,step) => evidence.get(label).push(step)
  let expiry

  async function response(path, actor, expected = 200, method, body) {
    const result = await request(path,actor,method,body)
    verify(result.status===expected)
    return expected===200 ? result.json() : null
  }
  const visibility = value => response('/me/profile-visibility',a,204,'PUT',{profileVisibility:value})
  const requestFriend = () => response('/me/relationships/'+a.username,b,204,'POST')
  const acceptFriend = () => response('/me/relationships/'+b.username+'/accept',a,204,'POST')
  const friend = async () => { await requestFriend(); await acceptFriend() }
  const block = (by,peer) => response('/me/blocks/'+peer.username,by,204,'PUT')
  const setTrip = (id,value) => owner.query('UPDATE public.trip SET visibility=$2 WHERE id=$1',[id,value])
  async function projection(path, actor, id, expected) {
    const body = await response(path,actor)
    verify(JSON.stringify(body).includes(id)===expected)
    return body
  }
  async function profileTrip(actor,id,visible) {
    const body = await response(profile,actor)
    verify(Array.isArray(body.trips))
    const row = body.trips.find(trip=>trip.id===id)
    verify(Boolean(row)===visible)
    return row
  }
  async function upload(id) {
    const form = new FormData()
    form.set('cover',new Blob([image],{type:'image/png'}),'cover.png')
    const body = await response('/me/trips/'+id+'/cover',a,200,'PUT',form)
    const prefix = 'users/'+a.appId+'/trips/'+id+'/cover/'
    verify(typeof body.coverStoragePath==='string' && body.coverStoragePath.startsWith(prefix)
      && /^[a-f0-9-]{36}\.png$/.test(body.coverStoragePath.slice(prefix.length)) && body.cleanupPending===false)
    return body.coverStoragePath
  }
  async function signed(actor,id,key,observeClaims) {
    const started = Date.now()
    const {coverUrl} = await profileTrip(actor,id,true)
    const url = checkedSignedUrl(coverUrl,key)
    return {url,deadline:signedDeadline(url,started,Date.now(),observeClaims)}
  }
  async function readSigned(url,allowed,probe) {
    const start = Date.now()
    const result = await fetch(url,{redirect:'manual',cache:'no-store',
      headers:{'cache-control':'no-cache, no-store',pragma:'no-cache'},signal:AbortSignal.timeout(10_000)})
    const serverTime = Date.parse(result.headers.get('date'))
    const skew = serverTime-(start+Math.floor((Date.now()-start)/2))
    const rawAge = result.headers.get('age')
    const age = rawAge===null ? null : Number(rawAge)
    const redirect = result.redirected || result.status>=300 && result.status<400 || result.headers.has('location')
    let matchesContent = false
    let expirationReason = 'UNRECOGNIZED'
    if (result.status===200) matchesContent = Buffer.from(await result.arrayBuffer()).equals(image)
    else if (!redirect) {
      const body = await result.json().catch(()=>null)
      expirationReason = storageExpirationReason(result.status,body)
    }
    const expirationResponse = expirationReason!=='UNRECOGNIZED'
    if (probe) {
      const bounded = n => Number.isSafeInteger(n) && Math.abs(n)<=86_400_000 ? n : null
      observe('SIGNED_URL_EXPIRATION',{
        stage:allowed ? 'BEFORE' : 'AFTER',httpStatus:result.status,clockSkewMs:bounded(skew),
        requestFromExpiryMs:bounded(start-probe.deadline),ageSeconds:bounded(age),redirect,
        ...(allowed ? {matchesContent} : {expirationResponse,expirationReason})
      })
    }
    verify(!redirect && (rawAge===null || age===0))
    if (allowed) verify(result.status===200 && matchesContent)
    else {
      verify(!probe || Number.isFinite(serverTime) && serverTime>=probe.deadline)
      verify(expirationResponse)
    }
  }
  async function contest(label) {
    const id = contests.get(label)
    const started = new Date(Date.now()-60_000)
    const ends = new Date(Date.now()+3_600_000)
    await owner.query('INSERT INTO public."photoContest" (id,"countryId","startsAt","endsAt",status) VALUES($1,$2,$3,$4,\'OPEN\')',[id,country,started,ends])
    return ['/community/photo-contests/'+id,id]
  }
  async function snapshot(id) {
    return (await owner.query(`SELECT
      (SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.id),'[]') FROM public."photoContestSubmission" s WHERE "contestId"=$1) AS submissions,
      (SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY to_jsonb(v)::text),'[]') FROM public."photoContestVote" v WHERE "contestId"=$1) AS votes`,[id])).rows[0]
  }
  async function scenario(label, run) {
    const id = trips.get(label)
    await test(label,async () => {
      try {
        try {
          await clearPair()
          await visibility('PUBLIC')
          await run(id)
        } finally {
          await setTrip(id,'private')
        }
        outcomes.push(true)
        record(label,'PASS',evidence.get(label))
      } catch {
        outcomes.push(false)
        record(label,'FAIL',evidence.get(label))
        throw Error('PRIVACY_SCENARIO_FAILED')
      }
    })
  }
  const cases = [
    ['SIGNED_URL_RESIDUAL',async id => {
      await setTrip(id,'public')
      const key = await upload(id)
      const link = await signed(b,id,key)
      await readSigned(link.url,true)
      await visibility('PRIVATE')
      await response(profile,b,404)
      await readSigned(link.url,true)
    }],
    ['OWNER_PRIVATE',async id => { await visibility('PRIVATE'); await profileTrip(a,id,true) }],
    ['ANONYMOUS_PUBLIC',async id => { await setTrip(id,'public'); await profileTrip(null,id,true) }],
    ['ACCEPTED_FRIEND',async id => {
      await setTrip(id,'friends')
      await visibility('FRIENDS')
      await friend()
      await projection(shared(id),b,id,true)
    }],
    ['PENDING_FRIEND',async id => {
      await setTrip(id,'friends')
      await requestFriend()
      await profileTrip(b,id,false)
    }],
    ['PROFILE_CEILING',async id => {
      await setTrip(id,'public')
      await visibility('PRIVATE')
      await response(profile,null,404)
    }],
    ['FUTURE_UTC',async id => {
      await owner.query(`UPDATE public.trip SET visibility='public',
        "startDate"=(date_trunc('day',now() AT TIME ZONE 'UTC')+interval '1 day') AT TIME ZONE 'UTC' WHERE id=$1`,[id])
      await friend()
      await upload(id)
      const [path] = await contest('FUTURE_UTC')
      const participation = await response(path+'/participation',a)
      verify(Array.isArray(participation.eligibleTrips) && !participation.eligibleTrips.some(trip=>trip.id===id))
      await profileTrip(a,id,true)
      await profileTrip(b,id,false)
      await profileTrip(null,id,false)
      await response(shared(id),b,404)
      await projection(feed,null,id,false)
    }],
    ...[[a,b,'OWNER_BLOCKS'],[b,a,'VIEWER_BLOCKS']].map(([by,peer,label])=>[label,async id => {
      await setTrip(id,'friends')
      await friend()
      await projection(shared(id),b,id,true)
      await block(by,peer)
      await response(shared(id),b,404)
      await response(profile,b,404)
    }]),
    ['PROFILE_REVOKED',async id => {
      await setTrip(id,'public')
      const key = await upload(id)
      await signed(b,id,key)
      await visibility('PRIVATE')
      await response(profile,b,404)
      await projection(feed,null,id,false)
    }],
    ['TRIP_REVOKED',async id => {
      await setTrip(id,'public')
      const key = await upload(id)
      await signed(b,id,key)
      await setTrip(id,'private')
      await profileTrip(b,id,false)
      await projection(feed,null,id,false)
    }],
    ['FRIENDSHIP_REVOKED',async id => {
      await setTrip(id,'friends')
      const key = await upload(id)
      await friend()
      await signed(b,id,key)
      await response('/me/relationships/'+a.username,b,204,'DELETE')
      await profileTrip(b,id,false)
      await response(shared(id),b,404)
    }],
    ['PUBLIC_PROJECTIONS',async id => {
      await setTrip(id,'public')
      await block(a,b)
      for (const path of [feed,explorer]) {
        const anonymous = await projection(path,null,id,true)
        const authenticated = await projection(path,b,id,true)
        verify(JSON.stringify(anonymous)===JSON.stringify(authenticated))
      }
    }],
    ['COMMUNITY_AGGREGATES',async id => {
      await setTrip(id,'public')
      await response('/me/profile-visibility',b,204,'PUT',{profileVisibility:'PUBLIC'})
      await setTrip(witnessTrip,'public')
      try {
        // Anonymous totals count started trips; only the individual projection is privacy filtered.
        for (const [stage,expectedPublicCount] of [['BEFORE',2],['AFTER',1]]) {
          if (stage==='AFTER') await setTrip(id,'private')
          const result = await request(explorer,null)
          const body = result.status===200 ? await result.json().catch(()=>null) : null
          const {rows:[counts]} = await owner.query(`SELECT
            count(DISTINCT t."userId")::int AS "startedCount",
            (count(DISTINCT t."userId") FILTER (WHERE t.visibility='public' AND u."profileVisibility"='PUBLIC'))::int AS "publicCount"
            FROM public.trip t JOIN public."user" u ON u.id=t."userId"
            JOIN public."tripCountry" tc ON tc."tripId"=t.id
            WHERE tc."countryId"=$1 AND t."startDate" <
              (date_trunc('day',now() AT TIME ZONE 'UTC')+interval '1 day') AT TIME ZONE 'UTC'`,[country])
          const travelers = Number.isSafeInteger(body?.stats?.travelers) ? body.stats.travelers : null
          const subjectVisible = Array.isArray(body?.recentTrips) ? body.recentTrips.some(trip=>trip.id===id) : null
          const witnessVisible = Array.isArray(body?.recentTrips) ? body.recentTrips.some(trip=>trip.id===witnessTrip) : null
          observe('COMMUNITY_AGGREGATES',{stage,httpStatus:result.status,expected:2,expectedPublicCount,travelers,subjectVisible,witnessVisible,...counts})
        }
        for (const row of evidence.get('COMMUNITY_AGGREGATES')) {
          verify(row.httpStatus===200 && row.publicCount===row.expectedPublicCount && row.startedCount===row.expected && row.travelers===row.expected
            && row.subjectVisible===(row.stage==='BEFORE') && row.witnessVisible===true)
        }
      } finally {
        await setTrip(witnessTrip,'private')
      }
    }],
    ['CONTEST_PROJECTION',async id => {
      await setTrip(id,'public')
      const key = await upload(id)
      const [path] = await contest('CONTEST_PROJECTION')
      await response(path+'/submissions',a,204,'POST',{tripId:id})
      const anonymous = await projection(path,null,id,true)
      const suppliedJwt = await projection(path,b,id,true)
      verify(anonymous.submissions.length===1 && suppliedJwt.submissions.length===1)
      const withoutSignature = body => ({...body,submissions:body.submissions.map(submission=>({
        ...submission,imageUrl:checkedSignedUrl(submission.imageUrl,key).pathname
      }))})
      verify(JSON.stringify(withoutSignature(anonymous))===JSON.stringify(withoutSignature(suppliedJwt)))
      await visibility('PRIVATE')
      await projection(path,null,id,false)
      await projection(path,b,id,false)
    }],
    ['VOTE_REFUSED',async id => {
      await setTrip(id,'public')
      await upload(id)
      const [path,contestId] = await contest('VOTE_REFUSED')
      await response(path+'/submissions',a,204,'POST',{tripId:id})
      const initial = await snapshot(contestId)
      verify(initial.submissions.length===1 && initial.votes.length===0)
      const [{id:submissionId}] = initial.submissions
      await verifyBlockedVote({actor:b,path,submissionId,read:()=>snapshot(contestId),
        respond:response,block:()=>block(a,b)})
    }],
    ['SUBMISSION_REFUSED',async id => {
      await upload(id)
      const [path,contestId] = await contest('SUBMISSION_REFUSED')
      const before = await snapshot(contestId)
      await response(path+'/submissions',a,400,'POST',{tripId:id})
      verify(JSON.stringify(await snapshot(contestId))===JSON.stringify(before))
    }]
  ]

  // Start the only long-lived probe before the independent scenarios.
  if (selected.includes('SIGNED_URL_EXPIRATION')) {
    const id = trips.get('SIGNED_URL_EXPIRATION')
    let step = 'MAKE_PUBLIC'
    try {
      await visibility('PUBLIC')
      await setTrip(id,'public')
      step = 'UPLOAD'
      const key = await upload(id)
      step = 'SIGN'
      expiry = await signed(b,id,key,claim=>observe('SIGNED_URL_EXPIRATION',claim))
      step = 'READ_BEFORE'
      await readSigned(expiry.url,true,expiry)
      step = 'REVOKE'
      await setTrip(id,'private')
      await profileTrip(b,id,false)
    } catch {
      observe('SIGNED_URL_EXPIRATION',{stage:'SETUP_FAILED',step})
      expiry = null
    } finally {
      await setTrip(id,'private')
    }
  }
  for (const [label,run] of cases) if (selected.includes(label)) await scenario(label,run)
  if (selected.includes('SIGNED_URL_EXPIRATION')) await test('SIGNED_URL_EXPIRATION',{timeout:935_000},async () => {
    try {
      verify(expiry)
      await wait(Math.max(0,expiry.deadline+2_000-Date.now()))
      await readSigned(expiry.url,false,expiry)
      outcomes.push(true)
      record('SIGNED_URL_EXPIRATION','PASS',evidence.get('SIGNED_URL_EXPIRATION'))
    } catch {
      outcomes.push(false)
      if (expiry && !evidence.get('SIGNED_URL_EXPIRATION').some(step=>step.stage==='AFTER')) {
        observe('SIGNED_URL_EXPIRATION',{stage:'PROBE_FAILED'})
      }
      record('SIGNED_URL_EXPIRATION','FAIL',evidence.get('SIGNED_URL_EXPIRATION'))
      throw Error('PRIVACY_EXPIRATION_FAILED')
    }
  })
  return outcomes.length===selected.length && outcomes.every(Boolean)
}
