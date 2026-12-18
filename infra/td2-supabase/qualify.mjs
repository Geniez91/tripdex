import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash, createHmac } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { checkRuntimeConfig, checkRuntimeMounts, checkMountedHashes } from './runtime-attestation.mjs'

const project = 'tripdex-td2-auth-storage'
const services = ['auth','db','gateway','rest','runner','storage','witness']
const root = fileURLToPath(new URL('.', import.meta.url))
const dockerArgs = ['--context','desktop-linux']
const compose = ['compose','--project-name',project,'--env-file','.local/compose.env','-f','compose.yaml']
const env = Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => /^(path|systemroot|windir|temp|tmp|userprofile|appdata|localappdata|home|programfiles|programdata)$/i.test(name)))

function requireState(ok, code) {
  if (!ok) throw Error(code)
}

export function checkImage(ref) {
  requireState(/^[-\w./:]+@sha256:[a-f0-9]{64}$/.test(ref), 'IMAGE_NOT_PINNED')
}

export function checkTopology(container, network, id, service) {
  const net = service === 'witness' ? 'witness' : 'lab'
  const name = project + '_' + net
  const attached = container.NetworkSettings.Networks
  const host = container.HostConfig
  requireState(container.Config.Labels['com.docker.compose.project'] === project
    && container.Config.Labels['com.docker.compose.service'] === service
    && container.Image === id && container.State.Running, 'CONTAINER_IDENTITY')
  requireState(!host.Privileged && !host.PublishAllPorts && !host.PidMode
    && (host.CapAdd ?? []).length === 0 && Object.keys(host.PortBindings ?? {}).length === 0
    && Object.values(container.NetworkSettings.Ports ?? {}).every(value => value === null),
  'UNSAFE_CONTAINER')
  requireState(Object.keys(attached).length === 1 && attached[name]?.NetworkID === network.Id
    && network.Name === name && network.Internal && network.Driver === 'bridge'
    && !network.EnableIPv6 && network.Labels['com.docker.compose.project'] === project, 'UNSAFE_NETWORK')
  return attached[name].IPAddress
}

const bootstrapStages = new Set(["TARGET_GUARD","AUTH_ROLE_PASSWORD","STORAGE_ROLE_PASSWORD","REST_ROLE_CREATE","REST_ROLE_MEMBERSHIP","APP_OWNER_CREATE","APP_RUNTIME_CREATE","PLATFORM_PUBLIC_CONNECT_REVOKE","PLATFORM_SERVICE_CONNECT_GRANT","TEMPLATE_PUBLIC_CONNECT_REVOKE","ROLES_COMMIT","APP_DATABASE_CREATE","APP_PUBLIC_ACCESS_REVOKE","APP_RUNTIME_CONNECT_GRANT","APP_DATABASE_ENABLE"])

export function bootstrapStage(stdout) {
  const markers = [...String(stdout ?? '').matchAll(/^TD2_SQL_STAGE ([A-Z_]+)\r?$/gm)]
  if (!markers.length || markers.some(([, stage]) => !bootstrapStages.has(stage))) return undefined
  return markers.at(-1)[1]
}

export function dockerFailure(error, args, service) {
  const operation = service ? 'EXEC_' + service : args[0] === 'compose'
    ? 'COMPOSE_' + (args.includes('exec') ? 'EXEC_' + String(args[args.indexOf('exec') + 2] ?? '') :
      args.includes('config') ? 'CONFIG' : 'PS')
    : args.slice(0,args[0] === 'inspect' ? 1 : 2).join('_')
  const safeOperation = operation.toUpperCase().replace(/[^A-Z_]/g,'').slice(0,40)
  const stderr = String(error.stderr ?? '')
  if (error.code === 'ETIMEDOUT') return safeOperation + '_TIMEOUT'
  if (error.code === 'ENOENT') return 'DOCKER_EXECUTABLE_MISSING'
  if (error.code === 'ENOBUFS') return safeOperation + '_OUTPUT_LIMIT'
  if (safeOperation.endsWith('EXEC_DB')) {
    const sqlstate = /(?:^|\n)(?:psql:.*?:\s*)?(?:ERROR|FATAL):\s+([0-9A-Z]{5})(?=\s|$)/.exec(stderr)?.[1]
    if (sqlstate) return 'POSTGRES_SQLSTATE_' + sqlstate
    if (/authentication failed|no password supplied|no pg_hba.conf entry/i.test(stderr)) return 'POSTGRES_AUTHENTICATION_REFUSED'
    if (/could not connect|connection refused|no such file or directory/i.test(stderr)) return 'POSTGRES_CONNECTION_UNAVAILABLE'
  }
  if (/permission denied|access is denied/i.test(stderr)) return safeOperation + '_PERMISSION_DENIED'
  if (/is not running|is restarting/i.test(stderr)) return safeOperation + '_SERVICE_NOT_RUNNING'
  if (/no such (container|network|volume|image)|not found/i.test(stderr)) return safeOperation + '_RESOURCE_MISSING'
  const probe = /^LOCAL_PROBE_(AUTH|STORAGE|REST|EGRESS|BUCKET|AUTHORIZATION|MODE)_(UNAVAILABLE|REFUSED|INVALID|FAILED)$/m.exec(stderr)?.[0]
  if (safeOperation.endsWith('EXEC_RUNNER') && probe) return probe
  return safeOperation + '_FAILED'
}

export async function waitForReady(probe, {timeout = 30_000, interval = 1000, now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve,ms)), timeoutCode = 'SERVICE_READINESS_TIMEOUT'} = {}) {
  const deadline = now() + timeout
  for (;;) {
    if (await probe()) return
    const remaining = deadline - now()
    if (remaining <= 0) throw Error(timeoutCode)
    await sleep(Math.min(interval,remaining))
  }
}

const run = (...args) => docker(args)

function docker(args, input, runnerReport = false, timeout = 70_000, service) {
  const report = output => String(output ?? '').split(/\r?\n/).filter(line =>
    /^(PASS WITH KNOWN DEBT npm-graph|(PASS|FAIL) (node|lockfile|package-versions|npm-graph|sharp|esbuild|rollup|lightningcss|chromium)( [A-Z_]{1,48})?)$/.test(line)
  ).forEach(line => console.log(line))
  try {
    const output = execFileSync('docker', [...dockerArgs,...args], {
      cwd:root, env, encoding:'utf8', timeout, windowsHide:true, input, stdio:[input ? 'pipe' : 'ignore','pipe','pipe']
    }).trim()
    if (runnerReport) {
      report(output)
      return output.split(/\r?\n/).at(-1)
    }
    return output
  } catch (error) {
    if (runnerReport) {
      report(error.stdout)
      throw Error('LINUX_RUNNER_NOT_QUALIFIED')
    }
    const failure = Error(dockerFailure(error,args,service))
    if (service === 'db' && input) failure.stage = bootstrapStage(error.stdout) ?? 'BEFORE_FIRST_SQL_STAGE'
    throw failure
  }
}
const read = path => readFileSync(root + path)
function targetExec(target, args, {input,runnerReport,timeout} = {}) {
  return docker(['exec', ...(input ? ['-i'] : []),target.id,...args],input,runnerReport,timeout,target.service)
}
const hash = data => createHash('sha256').update(data).digest('hex')

export function checkLocalAcl({secret = false, receipt = false} = {}) {
  requireState(process.platform === 'win32' && process.env.SystemRoot, 'WINDOWS_ACL_REQUIRED')
  const shell = process.env.SystemRoot + '/System32/WindowsPowerShell/v1.0/powershell.exe'
  try {
    const result = execFileSync(shell, ['-NoProfile','-NonInteractive','-File',root+'local-acl.ps1',
      ...(secret ? ['-RequireSecret'] : []), ...(receipt ? ['-RequireReceipt'] : [])],
    {cwd:root,env:{...env, PSExecutionPolicyPreference:process.env.PSExecutionPolicyPreference ?? ''},encoding:'utf8',timeout:10_000,windowsHide:true,stdio:['ignore','pipe','pipe']}).trim()
    requireState(result === 'ACL_PASS', 'ACL_CHECK_FAILED')
  } catch {
    throw Error('LOCAL_ACL_NOT_APPROVED')
  }
}

const receiptFiles = ['compose.yaml','gateway.conf','probe.mjs','runner-check.mjs','app-db.sql','qualify.mjs','runtime-attestation.mjs','local-acl.ps1','.local/compose.env']

export function checkSecrets(source, now = Math.floor(Date.now() / 1000)) {
  const values = new Map()
  for (const line of source.trimEnd().split(/\r?\n/)) {
    const match = /^(TD2_[A-Z_]+)=([a-zA-Z0-9._-]+)$/.exec(line)
    requireState(match && !values.has(match[1]), 'INVALID_SYNTHETIC_ENV')
    values.set(match[1], match[2])
  }
  const passwords = ['DB','AUTH_DB','STORAGE_DB','REST_DB','APP_DB']
    .map(role => values.get('TD2_' + role + '_PASSWORD'))
  const secret = values.get('TD2_JWT_SECRET')
  requireState(values.size === 8 && passwords.every(p => /^[a-f0-9]{48}$/.test(p))
    && new Set(passwords).size === passwords.length && /^[a-f0-9]{64}$/.test(secret), 'INVALID_SYNTHETIC_ENV')
  for (const [name, role] of [['ANON','anon'],['SERVICE','service_role']]) {
    const parts = values.get('TD2_' + name + '_KEY')?.split('.')
    requireState(parts?.length === 3, 'INVALID_SYNTHETIC_TOKEN')
    const [header, payload, signature] = parts
    const claims = JSON.parse(Buffer.from(payload,'base64url'))
    const alg = JSON.parse(Buffer.from(header,'base64url')).alg
    const expected = createHmac('sha256',secret).update(header+'.'+payload).digest('base64url')
    requireState(alg === 'HS256' && claims.iss === 'http://gateway:8000/auth/v1' && claims.role === role
      && Number.isSafeInteger(claims.iat) && Number.isSafeInteger(claims.exp)
      && claims.iat <= now && claims.exp > now && claims.exp - claims.iat === 604800
      && signature === expected, 'INVALID_SYNTHETIC_TOKEN')
  }
}

function inspectOne(...args) {
  const items = JSON.parse(run(...args))
  requireState(Array.isArray(items) && items.length === 1 && items[0], 'INVALID_DOCKER_INSPECTION')
  return items[0]
}

function inspectInputs() {
  checkLocalAcl({secret:true})
  requireState(inspectOne('context','inspect','desktop-linux').Endpoints?.docker?.Host
    === 'npipe:////./pipe/dockerDesktopLinuxEngine', 'DOCKER_NOT_LOCAL')
  checkSecrets(read('.local/compose.env').toString('utf8'))
  const resolved = run(...compose,'config','--format','json')
  const config = JSON.parse(resolved)
  const names = Object.keys(config.services).sort()
  requireState(config.name === project && names.join() === services.join(), 'UNEXPECTED_SERVICES')
  const refs = [...new Set(Object.values(config.services).map(service => service.image))].sort()
  requireState(refs.length === 6, 'UNEXPECTED_IMAGES')
  const images = {}
  const imageConfigs = {}
  for (const ref of refs) {
    checkImage(ref)
    const image = inspectOne('image','inspect',ref)
    requireState(image.Os === 'linux' && image.Architecture === 'amd64'
      && /^sha256:[a-f0-9]{64}$/.test(image.Id), 'WRONG_LOCAL_IMAGE')
    images[ref] = image.Id
    imageConfigs[ref] = image.Config
  }
  return {config,imageConfigs,receipt:{
    configSha256:hash(resolved), sha256:Object.fromEntries(receiptFiles.map(file => [file, hash(read(file))])), images
  }}
}

function preflight() {
  checkLocalAcl({secret:true,receipt:true})
  const approved = JSON.parse(read('.local/receipt.json'))
  const inputs = inspectInputs()
  const actual = inputs.receipt
  requireState(approved.configSha256 === actual.configSha256, 'UNAPPROVED_COMPOSE_CONFIG')
  for (const key of ['sha256','images']) {
    requireState(Object.keys(approved[key]).length === Object.keys(actual[key]).length
      && Object.entries(actual[key]).every(([name,value]) => approved[key][name] === value),
    'UNAPPROVED_INPUT')
  }
  return inputs
}

function attestContainer(container, network, inputs, service) {
  requireState(/^[a-f0-9]{64}$/.test(container.Id), 'CONTAINER_IDENTITY')
  const spec = inputs.config.services[service]
  const ip = checkTopology(container, network, inputs.receipt.images[spec.image], service)
  checkRuntimeConfig(container.Config,spec,inputs.imageConfigs[spec.image])
  const mounts = checkRuntimeMounts(container.Mounts,service,inputs.config,root,project,
    name => inspectOne('volume','inspect',name))
  return {id:container.Id,service,ip,mounts}
}

function attestMountedFiles(target, receipt) {
  checkMountedHashes(target.mounts,receipt.sha256,path => {
    const response = targetExec(target,['sha256sum','--',path],{timeout:5000})
    const parts = response.split(/\s+/)
    return parts.length === 2 && parts[1] === path ? parts[0] : undefined
  })
}

function inspectDb(inputs) {
  const id = run(...compose,'ps','-q','db')
  requireState(/^[a-f0-9]{12,64}$/.test(id) && run(...compose,'ps','-q') === id, 'DB_ONLY_REQUIRED')
  const container = inspectOne('inspect',id)
  const network = inspectOne('network','inspect',project+'_lab')
  const target = attestContainer(container,network,inputs,'db')
  requireState(Object.keys(network.Containers).join() === target.id, 'FOREIGN_NETWORK_MEMBER')
  attestMountedFiles(target,inputs.receipt)
  return target
}

const psql = ['psql','-X','-w','-v','ON_ERROR_STOP=1','-v','VERBOSITY=sqlstate','-h','/var/run/postgresql','-U','supabase_admin','-d','postgres']

async function inspectBootstrapState(target) {
  await waitForReady(() => {
    try {
      targetExec(target,['pg_isready','-q','-h','127.0.0.1','-p','5432','-U','postgres'],{timeout:5000})
      return true
    } catch (error) {
      if (error.message !== 'EXEC_DB_FAILED') throw error
      return false
    }
  })
  const state = targetExec(target,[...psql,'-At','-c',`BEGIN READ ONLY;
    SELECT CASE
      WHEN current_database() <> 'postgres' OR session_user <> 'supabase_admin' OR current_user <> 'supabase_admin'
        OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user)
        OR current_setting('server_version_num')::integer / 10000 <> 17 THEN 'UNEXPECTED_TARGET'
      WHEN NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'tripdex_auth_storage')
        AND NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('td2_rest','td2_auth_app_owner','td2_auth_app_runtime'))
        THEN 'NO_BOOTSTRAP_OBJECTS'
      WHEN EXISTS (
        SELECT 1 FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba
        JOIN pg_roles runtime ON runtime.rolname='td2_auth_app_runtime'
        WHERE d.datname='tripdex_auth_storage' AND r.rolname='td2_auth_app_owner'
          AND d.datallowconn
          AND has_database_privilege(runtime.oid,d.oid,'CONNECT')
          AND NOT has_database_privilege(runtime.oid,'postgres','CONNECT')
          AND NOT EXISTS (SELECT 1 FROM aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba)))
            WHERE grantee=0 AND privilege_type='CONNECT')
      ) AND (SELECT count(*) FROM pg_roles WHERE rolname IN ('td2_rest','td2_auth_app_owner','td2_auth_app_runtime'))=3
      THEN 'BOOTSTRAP_OBJECTS_PRESENT'
      ELSE 'PARTIAL_OR_UNEXPECTED_BOOTSTRAP'
    END;
    ROLLBACK;`])
  const match = /^BEGIN\r?\n(NO_BOOTSTRAP_OBJECTS|BOOTSTRAP_OBJECTS_PRESENT|PARTIAL_OR_UNEXPECTED_BOOTSTRAP|UNEXPECTED_TARGET)\r?\nROLLBACK$/.exec(state)
  requireState(match, 'INVALID_POSTGRES_STATE_REPORT')
  return match[1]
}

async function bootstrapDb(inputs) {
  const target = inspectDb(inputs)
  requireState(await inspectBootstrapState(target) === 'NO_BOOTSTRAP_OBJECTS', 'BOOTSTRAP_RECONCILIATION_REQUIRED')
  const sql = read('app-db.sql')
  requireState(hash(sql) === inputs.receipt.sha256['app-db.sql'], 'UNAPPROVED_INPUT')
  targetExec(target,[...psql,'-f','-'],{input:sql})
  requireState(await inspectBootstrapState(target) === 'BOOTSTRAP_OBJECTS_PRESENT', 'BOOTSTRAP_POSTCONDITION_FAILED')
}

function attestStack(inputs) {
  const networks = {}
  for (const key of ['lab','witness']) networks[key] = inspectOne('network','inspect',project+'_'+key)
  const targets = {}
  for (const service of services) {
    const id = run(...compose,'ps','-q',service)
    requireState(/^[a-f0-9]{12,64}$/.test(id), 'MISSING_OR_DUPLICATE_SERVICE')
    const container = inspectOne('inspect',id)
    const net = service === 'witness' ? 'witness' : 'lab'
    targets[service] = attestContainer(container,networks[net],inputs,service)
  }
  for (const key of ['lab','witness']) {
    const expected = services.filter(s => (s === 'witness') === (key === 'witness')).map(s => targets[s].id).sort()
    requireState(Object.keys(networks[key].Containers).sort().join() === expected.join(), 'FOREIGN_NETWORK_MEMBER')
  }
  for (const target of Object.values(targets)) attestMountedFiles(target,inputs.receipt)
  return targets
}

async function verifyNetwork({witness,runner}) {
  await waitForReady(() => {
    const status = targetExec(witness,['node','-e',
      "fetch('http://127.0.0.1:8080',{signal:AbortSignal.timeout(3000)}).then(async r=>{if(!r.ok||await r.text()!=='td2-witness')process.exit(1);console.log('PASS')},()=>console.log('PENDING'))"],{timeout:5000})
    requireState(['PASS','PENDING'].includes(status), 'INVALID_WITNESS_REPORT')
    return status === 'PASS'
  }, {timeoutCode:'WITNESS_READINESS_TIMEOUT'})
  requireState(targetExec(runner,['node','/probe.mjs','isolated',witness.ip],{timeout:5000}) === 'PASS', 'EGRESS_NOT_QUALIFIED')
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase()) {
  try {
    const mode = process.argv[2]
    requireState(process.argv.length === 3 && ['receipt','preflight','db-state','bootstrap-db','attest','network','bootstrap-bucket','runner','qualify'].includes(mode), 'UNKNOWN_OPERATION')
    let targets
    if (mode === 'receipt') {
      console.log(JSON.stringify(inspectInputs().receipt, null, 2))
    } else {
      const inputs = preflight()
      if (mode === 'db-state') {
        const state = await inspectBootstrapState(inspectDb(inputs))
        console.log(JSON.stringify({mode,state}))
        requireState(['NO_BOOTSTRAP_OBJECTS','BOOTSTRAP_OBJECTS_PRESENT'].includes(state), 'BOOTSTRAP_RECONCILIATION_REQUIRED')
      } else if (mode === 'bootstrap-db') await bootstrapDb(inputs)
      else if (mode !== 'preflight') {
        targets = attestStack(inputs)
        if (mode !== 'attest') await verifyNetwork(targets)
      }
    }
    if (mode === 'runner') {
      const lock = hash(read('../../package-lock.json'))
      requireState(targetExec(targets.runner,['node','/runner-check.mjs',lock],{runnerReport:true}) === 'PASS', 'LINUX_RUNNER_NOT_QUALIFIED')
    }
    if (mode === 'bootstrap-bucket' || mode === 'qualify') {
      for (const service of ['auth','storage','rest']) {
        await waitForReady(() => {
          const status = targetExec(targets.runner,['node','/probe.mjs','ready',service],{timeout:5000})
          requireState(['PASS','PENDING'].includes(status), 'INVALID_READINESS_REPORT')
          return status === 'PASS'
        }, {timeoutCode:service.toUpperCase() + '_READINESS_TIMEOUT'})
      }
      requireState(targetExec(targets.runner,['node','/probe.mjs', mode === 'qualify' ? 'verify-bucket' : mode]) === 'PASS', 'BUCKET_NOT_QUALIFIED')
    }
    if (mode === 'qualify') {
      const identity = targetExec(targets.db,['sh','-ec',
        'export PGPASSWORD="$TD2_APP_DB_PASSWORD"; exec psql -X -w -v ON_ERROR_STOP=1 -At -h 127.0.0.1 -U td2_auth_app_runtime -d tripdex_auth_storage -c "$1"',
        'td2', "SELECT current_database(), session_user, current_user, NOT has_database_privilege(current_user, 'postgres', 'CONNECT'), NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p'))"])
      requireState(identity === 'tripdex_auth_storage|td2_auth_app_runtime|td2_auth_app_runtime|t|t', 'APP_DB_NOT_QUALIFIED')
    }
    if (mode !== 'receipt') console.log(JSON.stringify({mode,status:'PASS'}))
  } catch (error) {
    console.error(JSON.stringify({status:'FAIL',code:/^[A-Z_0-9]+$/.test(error.message) ? error.message : 'UNQUALIFIED',
      stage:error.stage}))
    process.exitCode = 1
  }
}
