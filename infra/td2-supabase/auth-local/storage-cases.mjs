import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { verify } from './http-cases.mjs'

const require = createRequire(import.meta.url)
const gateway = 'http://gateway:8000'
const bucket = 'trip-covers'
const object = '/object/' + bucket
const list = '/object/list/' + bucket
const operations = ['READ','LIST','UPLOAD','DELETE']
export const storageScenarios = [
  'COVER_UPLOAD','COVER_SIGNED_READ','COVER_REPLACEMENT','COVER_REMOVAL',
  'FORMAT_REFUSED','SIGNATURE_REFUSED','SIZE_REFUSED','NON_OWNER_UPLOAD','NON_OWNER_DELETE','PUBLIC_READ_REFUSED',
  ...['ANON','AUTHENTICATED'].flatMap(role => operations.map(op => 'DIRECT_'+role+'_'+op))
]

function prefixFor(userId,tripId) {
  verify([userId,tripId].every(id => /^[A-Za-z0-9_-]{1,128}$/.test(id)))
  return 'users/'+userId+'/trips/'+tripId+'/cover/'
}

export function checkedSignedUrl(value,key) {
  const url = new URL(value)
  verify(url.origin === gateway && !url.username && !url.password && !url.hash
    && url.pathname === '/storage/v1/object/sign/'+bucket+'/'+key
    && url.searchParams.size === 1 && Boolean(url.searchParams.get('token')))
  return url
}

function request(url,options) {
  return fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(10_000)})
}

function storageClient(anon,admin) {
  const send = (path,{method='GET',body,type,actor=admin}={}) => request(gateway+'/storage/v1'+path,{
    method,body,headers:{apikey:actor===admin ? admin : anon,authorization:'Bearer '+actor,
      ...(type ? {'content-type':type} : {})}
  })
  const inventory = async prefix => {
    const response = await send(list,{method:'POST',type:'application/json',
      body:JSON.stringify({prefix:prefix.slice(0,-1),limit:100,offset:0})})
    verify(response.status===200)
    const rows = await response.json()
    verify(Array.isArray(rows) && rows.length<100)
    const names = rows.map(row=>row?.name)
    verify(names.every(name=>typeof name==='string' && /^(?:[a-f0-9-]{36}\.(?:jpg|png|webp)|forbidden\.png)$/.test(name))
      && new Set(names).size===names.length)
    return names.sort()
  }
  return {send,inventory}
}

function nest(tripId,token,{method='GET',data,mime='image/png'}={}) {
  const headers = {authorization:'Bearer '+token}
  let body
  if (data) {
    body = new FormData()
    body.set('cover',new Blob([data],{type:mime}),'cover')
  }
  const suffix = method==='GET' ? '' : '/cover'
  return request('http://localhost:3001/me/trips/'+tripId+suffix,{method,headers,body})
}

export async function storageSuite({a,b,anon,admin,trips,readTrip,record}) {
  verify(![a.token,b.token,anon].includes(admin))
  const {send,inventory} = storageClient(anon,admin)
  const sharp = require('sharp')
  const png = await sharp({create:{width:1,height:1,channels:3,background:'#ff0000'}}).png().toBuffer()
  const otherPng = await sharp({create:{width:1,height:1,channels:3,background:'#0000ff'}}).png().toBuffer()
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64')
  const outcomes = []

  async function snapshot(trip) {
    const row = await readTrip(trip.id)
    verify(row && row.userId===a.appId)
    const files = []
    for (const name of await inventory(trip.prefix)) {
      const file = await send(object+'/'+trip.prefix+name)
      verify(file.status===200)
      files.push({name,sha256:createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex')})
    }
    return {path:row.coverStoragePath, updatedAt:row.updatedAt,files}
  }
  async function upload(trip, data = png) {
    const response = await nest(trip.id,a.token,{method:'PUT',data})
    verify(response.status===200 && response.headers.get('cache-control')==='private, no-store')
    const result = await response.json()
    const path = result?.coverStoragePath
    verify(typeof path==='string' && path.startsWith(trip.prefix)
      && /^[a-f0-9-]{36}\.png$/.test(path.slice(trip.prefix.length)) && result.cleanupPending===false)
    verify((await readTrip(trip.id)).coverStoragePath===path)
    return path
  }
  async function checkSigned(trip,key,bytes) {
    const detail = await nest(trip.id,a.token)
    verify(detail.status===200 && detail.headers.get('cache-control')==='private, no-store')
    const {coverUrl} = await detail.json()
    const signed = await request(checkedSignedUrl(coverUrl,key))
    verify(signed.status===200 && signed.headers.get('content-type')?.split(';')[0]==='image/png')
    verify(Buffer.from(await signed.arrayBuffer()).equals(bytes))
  }
  async function unchanged(trip,before) {
    const after = await snapshot(trip)
    verify(JSON.stringify(after)===JSON.stringify(before))
  }
  async function scenario(label,run) {
    const id = trips.get(label)
    const trip = {id,prefix:prefixFor(a.appId,id)}
    await test(label,async () => {
      try {
        const initial = await snapshot(trip)
        verify(initial.path===null && initial.files.length===0)
        await run(trip)
        record(label,'PASS')
        outcomes.push(true)
      } catch {
        record(label,'FAIL')
        outcomes.push(false)
        throw Error('STORAGE_SCENARIO_FAILED')
      }
    })
  }
  await scenario('COVER_UPLOAD',async trip => {
    const key = await upload(trip)
    const saved = await snapshot(trip)
    verify(saved.path===key && saved.files.length===1 && saved.files[0].name===key.slice(trip.prefix.length))
  })
  await scenario('COVER_SIGNED_READ',async trip => {
    const key = await upload(trip)
    await checkSigned(trip,key,png)
  })
  await scenario('COVER_REPLACEMENT',async trip => {
    const old = await upload(trip)
    const current = await upload(trip,otherPng)
    verify(old!==current)
    const names = await inventory(trip.prefix)
    verify(names.length===1 && names[0]===current.slice(trip.prefix.length))
    await checkSigned(trip,current,otherPng)
  })
  await scenario('COVER_REMOVAL',async trip => {
    await upload(trip)
    const response = await nest(trip.id,a.token,{method:'DELETE'})
    verify(response.status===200)
    const body = await response.json()
    verify(body.coverStoragePath===null && body.coverUrl===null && body.cleanupPending===false)
    const state = await snapshot(trip)
    verify(state.path===null && state.files.length===0)
  })

  for (const [label,params,expected] of [
    ['FORMAT_REFUSED',{method:'PUT',mime:'image/gif',data:gif},400],
    ['SIGNATURE_REFUSED',{method:'PUT',mime:'image/jpeg',data:png},400],
    ['SIZE_REFUSED',{method:'PUT',data:Buffer.concat([png,Buffer.alloc(5*1024*1024+1-png.length)])},413]
  ]) {
    await scenario(label,async trip => {
      await upload(trip)
      const before = await snapshot(trip)
      const response = await nest(trip.id,a.token,params)
      verify(response.status===expected)
      await unchanged(trip,before)
    })
  }

  for (const [label,params] of [['NON_OWNER_UPLOAD',{method:'PUT',data:png}],['NON_OWNER_DELETE',{method:'DELETE'}]]) {
    await scenario(label,async trip => {
      await upload(trip)
      const before = await snapshot(trip)
      const response = await nest(trip.id,b.token,params)
      verify(response.status===404)
      await unchanged(trip,before)
    })
  }

  function denied(response) {
    // Storage may wrap an access refusal in HTTP 400. Never accept a generic 400/5xx.
    if ([401,403,404].includes(response.status)) return true
    if (response.status !== 400) return false
    return response.json().then(body => [401,403,404].includes(Number(body?.statusCode ?? body?.status)))
  }
  await scenario('PUBLIC_READ_REFUSED',async trip => {
    const key = await upload(trip)
    const before = await snapshot(trip)
    verify(await denied(await send('/object/public/'+bucket+'/'+key,{actor:anon})))
    await unchanged(trip,before)
  })
  for (const [role,actor] of [['ANON',anon],['AUTHENTICATED',b.token]]) {
    for (const op of operations) {
      await scenario('DIRECT_'+role+'_'+op,async trip => {
        const key = await upload(trip)
        const before = await snapshot(trip)
        const params = {
          READ:[object+'/'+key,{}],
          LIST:[list,{method:'POST',type:'application/json',body:JSON.stringify({prefix:trip.prefix.slice(0,-1),limit:100})}],
          UPLOAD:[object+'/'+trip.prefix+'forbidden.png',{method:'POST',type:'image/png',body:png}],
          DELETE:[object,{method:'DELETE',type:'application/json',body:JSON.stringify({prefixes:[key]})}]
        }
        const [path,options] = params[op]
        const response = await send(path,{...options,actor})
        // For SELECT/DELETE under RLS, a successful response can be an empty result.
        if (response.status===200 && ['LIST','DELETE'].includes(op)) {
          const rows = await response.json()
          verify(Array.isArray(rows) && rows.length===0)
        } else verify(await denied(response))
        await unchanged(trip,before)
      })
    }
  }
  return outcomes.length===storageScenarios.length && outcomes.every(Boolean)
}

export async function cleanStorage({anon,admin,ownerId,trips}) {
  const {send,inventory} = storageClient(anon,admin)
  const prefixes = [...trips.values()].map(id=>prefixFor(ownerId,id))
  let removed = 0
  for (const prefix of prefixes) {
    const names = await inventory(prefix)
    if (names.length) {
      const result = await send(object,{method:'DELETE',type:'application/json',
        body:JSON.stringify({prefixes:names.map(name=>prefix+name)})})
      verify(result.status===200)
      removed += names.length
    }
    verify((await inventory(prefix)).length===0)
  }
  return {prefixesVerified:prefixes.length,objectsRemoved:removed,objectsRemaining:0}
}
