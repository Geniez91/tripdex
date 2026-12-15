import { checkRuntimeConfig, checkRuntimeMounts, checkMountedHashes } from './runtime-attestation.mjs'
import { readFile } from 'node:fs/promises'
import { createHmac } from 'node:crypto'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkImage, checkSecrets, checkTopology } from './qualify.mjs'
import { bootstrapStage, dockerFailure, waitForReady } from './qualify.mjs'

const project = 'tripdex-td2-auth-storage'
const name = project + '_lab'
function fixture() {
  return [{
    Config: {Labels:{'com.docker.compose.project':project,'com.docker.compose.service':'auth'}},
    Image:'image', State:{Running:true}, HostConfig:{},
    Mounts:[], NetworkSettings:{Networks:{[name]:{NetworkID:'network'}}, Ports:{}}
  }, {Id:'network', Name:name, Internal:true, Driver:'bridge', EnableIPv6:false,
    Labels:{'com.docker.compose.project':project}}, 'image','auth']
}

test('rejects tag-only images', () => {
  assert.throws(() => checkImage('local/image:17'), /IMAGE_NOT_PINNED/)
})
test('accepts a content-addressed image reference', () => {
  assert.doesNotThrow(() => checkImage('local/image@sha256:' + 'a'.repeat(64)))
})
test('accepts one internal project network and no exposed port', () => {
  assert.doesNotThrow(() => checkTopology(...fixture()))
})
test('rejects additional network attachments', () => {
  const args = fixture()
  args[0].NetworkSettings.Networks.escape = {}
  assert.throws(() => checkTopology(...args), /UNSAFE_NETWORK/)
})
test('rejects published ports even on loopback', () => {
  const args = fixture()
  args[0].NetworkSettings.Ports['9999/tcp'] = [{HostIp:'127.0.0.1'}]
  assert.throws(() => checkTopology(...args), /UNSAFE_CONTAINER/)
})
test('rejects a volume belonging to lot 5', () => {
  const mounts = [{Type:'volume',Name:'tripdex-td2-pg-data'}]
  assert.throws(() => checkRuntimeMounts(mounts,'auth',{services:{auth:{}}},'',project,()=>assert.fail()), /UNSAFE_MOUNT/)
})
test('rejects an incorrect project', () => {
  const args = fixture()
  args[0].Config.Labels['com.docker.compose.project'] = 'another-project'
  assert.throws(() => checkTopology(...args), /CONTAINER_IDENTITY/)
})

test('rejects credentials outside the synthetic schema', () => {
  assert.throws(() => checkSecrets('DATABASE_URL=unexpected'), /INVALID_SYNTHETIC_ENV/)
})

function syntheticEnv({serviceRole = 'service_role', expiration = 605000} = {}) {
  const secret = 'f'.repeat(64)
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const jwt = role => {
    const data = encode({alg:'HS256'}) + '.' + encode({
      role, iss:'http://gateway:8000/auth/v1', iat:200, exp:expiration
    })
    return data + '.' + createHmac('sha256', secret).update(data).digest('base64url')
  }
  return ['DB','AUTH_DB','STORAGE_DB','REST_DB','APP_DB']
    .map((role, i) => 'TD2_' + role + '_PASSWORD=' + String(i).repeat(48))
    .concat('TD2_JWT_SECRET=' + secret, 'TD2_ANON_KEY=' + jwt('anon'),
      'TD2_SERVICE_KEY=' + jwt(serviceRole)).join('\n')
}

test('accepts distinct synthetic credentials and correctly signed roles', () => {
  assert.doesNotThrow(() => checkSecrets(syntheticEnv(), 300))
})
test('rejects a service token carrying the anonymous role', () => {
  assert.throws(() => checkSecrets(syntheticEnv({serviceRole:'anon'}), 300), /INVALID_SYNTHETIC_TOKEN/)
})
test('rejects expired local tokens', () => {
  assert.throws(() => checkSecrets(syntheticEnv(), 605000), /INVALID_SYNTHETIC_TOKEN/)
})

test('classifies a psql syntax failure without emitting SQL or secret text', () => {
  const args = ['compose','exec','-T','db','psql']
  assert.equal(dockerFailure({stderr:'psql:<stdin>:9: ERROR:  42601\nsecret payload'},args),
    'POSTGRES_SQLSTATE_42601')
  assert.equal(dockerFailure({stderr:'psql: error: password authentication failed for user "private"'},args),
    'POSTGRES_AUTHENTICATION_REFUSED')
})

test('distinguishes Docker timeout, project config, and resource inspection failures', () => {
  assert.equal(dockerFailure({code:'ETIMEDOUT'},['compose','exec','-T','runner']),
    'COMPOSE_EXEC_RUNNER_TIMEOUT')
  assert.equal(dockerFailure({stderr:'invalid config password=secret'},['compose','config']),
    'COMPOSE_CONFIG_FAILED')
  assert.equal(dockerFailure({stderr:'Error: No such network: private'},['network','inspect','private']),
    'NETWORK_INSPECT_RESOURCE_MISSING')
})

test('readiness retries a pending read and stops once ready', async () => {
  let calls = 0
  let clock = 0
  await waitForReady(() => ++calls === 3,{timeout:10,interval:3,now:()=>clock,sleep:ms=>{clock+=ms}})
  assert.equal(calls,3)
})

test('readiness stops at the deadline and does not retry explicit refusals', async () => {
  let clock = 0
  await assert.rejects(waitForReady(() => false,{timeout:10,interval:3,now:()=>clock,sleep:ms=>{clock+=ms}}), /SERVICE_READINESS_TIMEOUT/)
  assert.equal(clock,10)
  await assert.rejects(waitForReady(() => { throw Error('LOCAL_PROBE_AUTH_REFUSED') },
    {sleep:()=>assert.fail('explicit refusal must not be retried')}), /LOCAL_PROBE_AUTH_REFUSED/)
})

test('bootstrap SQL uses a matched PostgreSQL dollar-quote delimiter', async () => {
  const text = await readFile(new URL('./app-db.sql',import.meta.url),'utf8')
  assert.match(text,/DO \$td2\$\r?\nBEGIN[\s\S]+\r?\nEND\r?\n\$td2\$;/)
  assert.doesNotMatch(text,/^DO \$$/m)
})

test('bootstrap step diagnostics report only fixed SQL markers', () => {
  assert.equal(bootstrapStage('BEGIN\nTD2_SQL_STAGE TARGET_GUARD\nDO\nTD2_SQL_STAGE AUTH_ROLE_PASSWORD\n'),
    'AUTH_ROLE_PASSWORD')
  assert.equal(bootstrapStage('TD2_SQL_STAGE PRIVATE_VALUE\nTD2_SQL_STAGE AUTH_ROLE_PASSWORD\n'), undefined)
  assert.equal(bootstrapStage('raw credential or SQL error'), undefined)
})

test('fixed bootstrap uses the existing local platform admin and creates no superuser', async () => {
  const script = await readFile(new URL('./app-db.sql',import.meta.url),'utf8')
  const launcher = await readFile(new URL('./qualify.mjs',import.meta.url),'utf8')
  assert.match(script,/session_user <> 'supabase_admin'/)
  assert.match(launcher,/'-h','\/var\/run\/postgresql','-U','supabase_admin','-d','postgres'/)
  const roles = script.split('\n').filter(line => line.startsWith('CREATE ROLE '))
  assert.equal(roles.length,3)
  assert.ok(roles.every(line => /\bNOSUPERUSER\b.*\bNOCREATEDB\b.*\bNOCREATEROLE\b.*\bNOBYPASSRLS\b/.test(line)))
  for (const stage of ['AUTH_ROLE_PASSWORD','STORAGE_ROLE_PASSWORD','REST_ROLE_MEMBERSHIP','TEMPLATE_PUBLIC_CONNECT_REVOKE','APP_DATABASE_CREATE']) {
    assert.ok(script.includes('TD2_SQL_STAGE ' + stage + '\n'))
  }
})

test('matches image defaults and approved Compose environment without order dependence', () => {
  const image = {Env:['PATH=/bin','KEY=default'],Cmd:['start']}
  const service = {environment:{KEY:'synthetic'}}
  assert.doesNotThrow(() => checkRuntimeConfig({Env:['KEY=synthetic','PATH=/bin'],Cmd:['start']},service,image))
})

test('rejects stale, missing, duplicate and injected environment values without echoing them', () => {
  const service = {environment:{KEY:'synthetic'}}
  const image = {Env:['PATH=/bin']}
  for (const Env of [['KEY=stale','PATH=/bin'],['PATH=/bin'],['KEY=synthetic','KEY=stale','PATH=/bin'],
    ['KEY=synthetic','PATH=/bin','HTTP_PROXY=unexpected']]) {
    assert.throws(() => checkRuntimeConfig({Env},service,image), /^(Error: )?(RUNTIME_ENV_MISMATCH|UNSAFE_RUNTIME_ENV)$/)
  }
})

test('rejects altered entrypoint despite an identical environment', () => {
  assert.throws(() => checkRuntimeConfig({Env:[],Entrypoint:['other']},{},{Entrypoint:['original']}),
    /RUNTIME_PROCESS_CONFIG_MISMATCH/)
})

const worktree = 'F:/tripdex/infra/td2-supabase/'
const gatewayTarget = '/etc/nginx/conf.d/default.conf'
const gatewayConfig = {services:{gateway:{volumes:[
  {type:'bind',source:worktree+'gateway.conf',target:gatewayTarget,read_only:true}
]}}}
const gatewayMount = {Type:'bind',RW:false,Source:'/run/desktop/mnt/host/f/tripdex/infra/td2-supabase/gateway.conf',Destination:gatewayTarget}

test('attests the exact bind source, destination and approved container bytes', () => {
  const hashes = {'gateway.conf':'a'.repeat(64)}
  const mounts = checkRuntimeMounts([gatewayMount],'gateway',gatewayConfig,worktree,project,()=>assert.fail())
  assert.doesNotThrow(() => checkMountedHashes(mounts,hashes,target => {
    assert.equal(target,gatewayTarget)
    return hashes['gateway.conf']
  }))
  assert.throws(() => checkMountedHashes(mounts,hashes,()=> 'b'.repeat(64)), /RUNTIME_FILE_HASH_MISMATCH/)
  assert.throws(() => checkMountedHashes(mounts,{},()=>assert.fail()), /RUNTIME_FILE_HASH_MISMATCH/)
})

test('rejects alternate bind sources, destination and access, even within the project', () => {
  for (const change of [{Source:worktree+'stale.conf'},{Destination:'/tmp/default.conf'},{RW:true}]) {
    assert.throws(() => checkRuntimeMounts([{...gatewayMount,...change}],'gateway',gatewayConfig,worktree,project,()=>assert.fail()),
      /UNSAFE_MOUNT|UNAPPROVED_BIND_SOURCE/)
  }
})

test('only accepts dedicated project volume with the inspected local mountpoint', () => {
  const volumeName = project+'_database'
  const config = {services:{db:{volumes:[{type:'volume',source:'database',target:'/data'}]}},volumes:{database:{name:volumeName}}}
  const mount = {Type:'volume', Driver:'local', RW:true, Name:volumeName, Source:'/var/lib/docker/volumes/database/_data', Destination:'/data'}
  const volume = {Name:volumeName,Driver:'local', Mountpoint:mount.Source,
    Labels:{'com.docker.compose.project':project,'com.docker.compose.volume':'database'}}
  assert.doesNotThrow(() => checkRuntimeMounts([mount],'db',config,worktree,project,()=>volume))
  assert.throws(() => checkRuntimeMounts([mount],'db',config,worktree,project,()=>({...volume,Options:{device:'foreign'}})), /UNAPPROVED_VOLUME/)
})
