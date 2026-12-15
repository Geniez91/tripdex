import { createHmac, randomBytes } from 'node:crypto'
import { test } from 'node:test'

export function verify(condition) {
  if (!condition) throw Error('AUTH_ASSERTION_FAILED')
}

const authUrl = 'http://gateway:8000/auth/v1'
const apiUrl = 'http://localhost:3001'

export function createAuthClient(anonKey) {
  return async (path, {method = 'GET', body, token, adminKey} = {}) => {
    const response = await fetch(authUrl+path, {
      method, redirect:'error', signal:AbortSignal.timeout(10_000),
      headers:{apikey:adminKey ?? anonKey, 'content-type':'application/json',
        ...(token || adminKey ? {authorization:'Bearer '+(token ?? adminKey)} : {})},
      body:body === undefined ? undefined : JSON.stringify(body)
    })
    return {status:response.status, data:await response.json().catch(()=>null)}
  }
}

export async function me(token) {
  const response = await fetch(apiUrl+'/me',{redirect:'error',signal:AbortSignal.timeout(10_000),
    headers:token === undefined ? {} : {authorization:'Bearer '+token}})
  return {status:response.status,data:await response.json().catch(()=>null),cache:response.headers.get('cache-control')}
}

const sign = (claims,key) => {
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const data = encode({alg:'HS256',typ:'JWT'})+'.'+encode(claims)
  return data+'.'+createHmac('sha256',key).update(data).digest('base64url')
}

export async function httpSuite({a,b,key,auth,count,record}) {
  const results = []
  async function scenario(label, fn) {
    await test(label, async () => {
      try {
        await fn()
        record(label,'PASS')
        results.push(true)
      } catch {
        record(label,'FAIL')
        results.push(false)
        throw Error('AUTH_SCENARIO_FAILED')
      }
    })
  }
  await scenario('PROVISION_ONCE', async () => {
    verify(await count(a.authId) === 0)
    const [one,two] = await Promise.all([me(a.token),me(a.token)])
    const repeated = await me(a.token)
    verify(one.status === 200 && two.status === 200 && repeated.status === 200
      && typeof one.data.id === 'string' && one.data.id === two.data.id && one.data.id === repeated.data.id
      && await count(a.authId) === 1)
    a.appId = one.data.id
  })
  await scenario('LOCAL_JWT', async () => {
    const reply = await me(a.token)
    verify(reply.status === 200 && reply.data.id === a.appId && reply.data.username === a.username
      && reply.cache?.includes('no-store'))
  })

  const [,encoded,signature] = b.token.split('.')
  const claims = JSON.parse(Buffer.from(encoded,'base64url'))
  const now = Math.floor(Date.now()/1000)
  const altered = b.token.slice(0,b.token.length-signature.length)
    +(signature.startsWith('A') ? 'B' : 'A')+signature.slice(1)
  for (const [label, token] of [
    ['ABSENT_JWT',undefined],['INVALID_JWT',altered],
    ['EXPIRED_JWT',sign({...claims,iat:now-7200,exp:now-3600},key)],
    ['FOREIGN_SIGNER_JWT',sign(claims,randomBytes(32).toString('hex'))]
  ]) {
    await scenario(label,async () => {
      verify(await count(b.authId) === 0)
      const reply = await me(token)
      verify(reply.status === 401 && reply.data?.code === 'AUTH_INVALID'
        && await count(b.authId) === 0)
    })
  }

  await scenario('USERNAME_COLLISION',async () => {
    const before = await me(a.token)
    const rejected = await me(b.token)
    verify(rejected.status === 409 && rejected.data?.code === 'USERNAME_TAKEN' && await count(b.authId) === 0)
    const updated = await auth('/user',{method:'PUT',token:b.token,body:{data:{username:b.username}}})
    verify(updated.status === 200)
    const accepted = await me(b.token)
    const after = await me(a.token)
    verify(accepted.status === 200 && accepted.data.username === b.username && accepted.data.id !== a.appId
      && await count(b.authId) === 1 && await count(a.authId) === 1
      && before.data.id === after.data.id && after.data.username === a.username)
    b.appId = accepted.data.id
  })
  return results.length === 7 && results.every(Boolean)
}
