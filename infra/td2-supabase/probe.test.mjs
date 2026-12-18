import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ensureBucket } from './probe.mjs'

const compliant = {id:'trip-covers', public:false, file_size_limit:5242880,
  allowed_mime_types:['image/webp','image/jpeg','image/png']}
const json = (body,status=200) => Response.json(body,{status})

function fake(responses) {
  const calls = []
  return {calls, request:async (path,options) => {
    calls.push({path,options})
    assert.ok(responses.length, 'unexpected request')
    return responses.shift()
  }}
}

test('creates only after Storage explicitly reports a missing bucket, then verifies it', async () => {
  const {request,calls} = fake([json({code:'NoSuchBucket',statusCode:'404'},400),json({}),json(compliant)])
  await ensureBucket(request,true)
  assert.deepEqual(calls.map(c=>[c.path,c.options?.method ?? 'GET']),
    [['/trip-covers','GET'],['','POST'],['/trip-covers','GET']])
  assert.equal(JSON.parse(calls[1].options.body).public,false)
})

test('accepts a compliant existing bucket without a write', async () => {
  const {request,calls} = fake([json(compliant)])
  await ensureBucket(request,true)
  assert.equal(calls.length,1)
})

test('rejects a non-compliant existing bucket without a write', async () => {
  const {request,calls} = fake([json({...compliant,public:true})])
  await assert.rejects(ensureBucket(request,true),/BUCKET_INVALID/)
  assert.equal(calls.length,1)
})

test('never creates on authorization errors, server failures, or ambiguous absence', async () => {
  for (const [status,body] of [
    [401,{code:'InvalidJWT'}],[403,{error:'AccessDenied'}],
    [500,{code:'NoSuchBucket',statusCode:404}],[404,{code:'NotFound',statusCode:404}],
    [400,{code:'InvalidRequest',statusCode:404}],[400,{code:'NoSuchBucket',statusCode:403}]
  ]) {
    const {request,calls} = fake([json(body,status)])
    await assert.rejects(ensureBucket(request,true),/BUCKET_REFUSED/)
    assert.equal(calls.length,1)
  }
})

test('verification mode never creates an absent bucket', async () => {
  const {request,calls} = fake([json({error:'NoSuchBucket',statusCode:404},400)])
  await assert.rejects(ensureBucket(request,false),/BUCKET_REFUSED/)
  assert.equal(calls.length,1)
})
