import { execFileSync, spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { createAuthClient, httpSuite, me, verify } from './http-cases.mjs'
import { cleanStorage, storageScenarios, storageSuite } from './storage-cases.mjs'
import { privacyDiagnosticScenarios, privacyRevalidationScenarios, privacyScenarios, privacyStorageLabels, privacySuite } from './privacy-cases.mjs'
import { baseRuntimePrivilegeIssue, privacyFixtures } from './privacy-fixtures.mjs'
import { failureDiagnostic } from './failure-diagnostics.mjs'
import { buildEnv as env, buildWeb, webEnv as makeWebEnv } from './web-build.mjs'

const require = createRequire(import.meta.url)
const {Client} = require('pg')
const {id,migratorPassword,key,browserOnly = false,storageOnly = false,privacyOnly = false,privilegesOnly = false,privacyDiagnostics = false,privacyRevalidation = false} = JSON.parse(readFileSync(0,'utf8'))
verify([browserOnly,storageOnly,privacyOnly].every(value=>typeof value==='boolean')
  && [browserOnly,storageOnly,privacyOnly].filter(Boolean).length<=1)
verify(typeof privilegesOnly==='boolean' && (!privilegesOnly || privacyOnly))
verify([privacyDiagnostics,privacyRevalidation].every(value=>typeof value==='boolean')
  && [privilegesOnly,privacyDiagnostics,privacyRevalidation].filter(Boolean).length<=1
  && (!(privacyDiagnostics || privacyRevalidation) || privacyOnly))
const mediaCampaign = storageOnly || privacyOnly
const initialized = browserOnly || mediaCampaign
const work = process.cwd()
const runtime = new URL(process.env.DATABASE_URL)
const anon = process.env.NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const admin = process.env.SUPABASE_SERVICE_ROLE_KEY
verify(/^[a-f0-9]{12}$/.test(id) && /^[a-f0-9]{48}$/.test(migratorPassword)
  && (initialized || /^[a-f0-9]{64}$/.test(key)))
verify(runtime.protocol === 'postgres:' && runtime.hostname === 'db' && runtime.port === '5432'
  && runtime.pathname === '/tripdex_auth_storage' && runtime.username === 'td2_auth_app_runtime'
  && /^[a-f0-9]{48}$/.test(runtime.password) && !runtime.search && !runtime.hash
  && process.env.SUPABASE_URL === 'http://gateway:8000'
  && process.env.NUXT_PUBLIC_SUPABASE_URL === 'http://gateway:8000'
  && process.env.NUXT_PUBLIC_API_BASE === 'http://localhost:3001' && anon && admin)

const maintenance = new URL(runtime)
maintenance.username = 'td2_auth_case_migrator'
maintenance.password = migratorPassword
maintenance.searchParams.set('options','-c role=td2_auth_app_owner')
const owner = new Client({connectionString:maintenance.href,connectionTimeoutMillis:5000})
const app = new Client({connectionString:runtime.href,connectionTimeoutMillis:5000})
const auth = createAuthClient(anon)
const accounts = ['a','b'].map(letter => ({
  email:letter+'-'+id+'@example.com',username:letter+id,password:randomBytes(20).toString('hex'),
  tripId:randomUUID(),title:'TD2 '+id+' '+letter.toUpperCase()
}))
const [a,b] = accounts
const privacySelected = privacyDiagnostics ? privacyDiagnosticScenarios
  : privacyRevalidation ? privacyRevalidationScenarios : privacyScenarios
const mediaLabels = privacyOnly ? privacySelected : storageOnly ? storageScenarios : []
const storageTrips = new Map(mediaLabels.map(label => [label,randomUUID()]))
const cleanupTrips = privacyOnly ? new Map(privacyStorageLabels.filter(label=>storageTrips.has(label)).map(label=>[label,storageTrips.get(label)])) : storageTrips
const contests = new Map((privacyOnly ? ['FUTURE_UTC','CONTEST_PROJECTION','VOTE_REFUSED','SUBMISSION_REFUSED'] : []).map(label=>[label,randomUUID()]))
const privacy = privacyOnly ? privacyFixtures({owner,accounts,contestIds:[...contests.values()]}) : null
const witnessTrip = privacyOnly ? randomUUID() : null
const tripIds = mediaCampaign ? [...storageTrips.values()] : accounts.map(account=>account.tripId)
if (witnessTrip) tripIds.push(witnessTrip)
const tripFilter = tripIds.map(tripId=>"'"+tripId+"'").join(',')
const country = 'td2-country-' + id
const tables = ['trip','tripCountry','tripCity','tripPlace']
const results = []
const record = (scenario,status,evidence) => results.push({scenario,status,...(evidence ? {evidence} : {})})
let phase = 'MAINTENANCE_IDENTITY', clean = false, accessGranted = false, ownerConnected = false
let appConnected = false, authStarted = false, nest, nuxt
let failedCommand = null, failure = null, cleanupFailure = null, storageCleanup = null

const webEnv = makeWebEnv(anon)
const apiEnv = {...env,HOST:'127.0.0.1',PORT:'3001',WEB_ORIGIN:'http://localhost:3000',
  DATABASE_URL:runtime.href,SUPABASE_URL:'http://gateway:8000',SUPABASE_SERVICE_ROLE_KEY:admin}
function command(name,executable,args,cwd,variables,input) {
  failedCommand = null
  try {
    return execFileSync(executable,args,{cwd,env:variables,input,timeout:240_000,maxBuffer:12*1024*1024,
      encoding:'utf8',stdio:[input ? 'pipe' : 'ignore','pipe','pipe']})
  } catch (error) {
    failedCommand = name
    throw error
  }
}
function launch(args,cwd,variables) {
  const process = spawn('/usr/bin/env',args,{cwd,env:variables,stdio:'ignore'})
  process.on('error', () => {})
  return process
}
async function stop(process) {
  if (!process?.pid || process.exitCode !== null || process.signalCode !== null) return
  const exit = once(process,'exit')
  process.kill('SIGTERM')
  const timer = setTimeout(()=>process.kill('SIGKILL'),3000)
  try { await exit } finally { clearTimeout(timer) }
}
async function ready(process,url,status) {
  for (let attempt=0;attempt<30;attempt++) {
    verify(process.pid && process.exitCode === null && process.signalCode === null)
    try {
      const response = await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(1000)})
      await response.body?.cancel()
      if (response.status === status) return
    } catch { /* Wait only for this known local endpoint. */ }
    await new Promise(resolve=>setTimeout(resolve,300))
  }
  throw Error('SERVICE_NOT_READY')
}

try {
  await owner.connect()
  ownerConnected = true
  const {rows:[target]} = await owner.query(`SELECT current_database()='tripdex_auth_storage'
    AND current_user='td2_auth_app_owner' AND session_user='td2_auth_case_migrator'
    AND (${initialized ? "to_regclass('prisma_contract.marker') IS NOT NULL" : `to_regnamespace('prisma_contract') IS NULL
      AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f'))`}) AS ready`)
  verify(target.ready)

  const prisma = work+'/node_modules/prisma/dist/prisma.js'
  if (initialized) {
    phase = 'PRISMA_VERIFY'
    const readOnly = new URL(maintenance)
    readOnly.searchParams.set('options','-c role=td2_auth_app_owner -c default_transaction_read_only=on')
    command('PRISMA_VERIFY',process.execPath,[prisma,'db','verify'],work+'/apps/api',{...env,DATABASE_URL:readOnly.href})
  }

  if (!privilegesOnly) {
    phase = 'SOURCE_BUILD'
    command('API_BUILD','npm',['run','build'],work+'/apps/api',env)
    if (!mediaCampaign) {
      failedCommand = 'WEB_BUILD'
      verify(buildWeb(work,anon))
      failedCommand = null
    }
  }

  if (!initialized) {
    phase = 'PRISMA_INIT'
    for (const [name,args] of [
      ['PRISMA_INIT_DRY_RUN',['init','--dry-run']],
      ['PRISMA_INIT',['init']],
      ['PRISMA_VERIFY',['verify']]
    ]) {
      command(name,process.execPath,[prisma,'db',...args],work+'/apps/api',{...env,DATABASE_URL:maintenance.href})
    }
  }

  phase = 'TEST_PRIVILEGES'
  failedCommand = 'PRIVILEGE_BASELINE'
  const {rows:[grants]} = await owner.query(`SELECT
    NOT has_table_privilege('td2_auth_app_runtime','public."user"','SELECT')
    AND NOT has_table_privilege('td2_auth_app_runtime','public."user"','INSERT')
    AND NOT has_table_privilege('td2_auth_app_runtime','public.trip','SELECT')
    AND NOT has_any_column_privilege('td2_auth_app_runtime','public.trip','UPDATE')
    AND NOT has_table_privilege('td2_auth_app_runtime','public."photoContestSubmission"','SELECT')
    AND NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND policyname IN
      ('td2_storage_case_update','td2_storage_case_submission')) AS clear`)
  if (privacy) await privacy.check()
  if (privacy && !grants.clear) throw Object.assign(Error(),{code:'PRIVACY_BASE_GRANTS_MISMATCH'})
  verify(grants.clear)
  failedCommand = 'PRIVILEGE_GRANT_BASE'
  await owner.query('BEGIN')
  try {
    await owner.query(`GRANT USAGE ON SCHEMA public, prisma_contract TO td2_auth_app_runtime;
      GRANT SELECT ON prisma_contract.marker TO td2_auth_app_runtime;
      GRANT SELECT, INSERT ON public."user" TO td2_auth_app_runtime;
      GRANT SELECT ON public.country, public.trip, public."tripCountry", public."tripCity", public."tripPlace"
        TO td2_auth_app_runtime;
      CREATE POLICY td2_auth_case_read ON public."user" FOR SELECT TO td2_auth_app_runtime
        USING (email IN ('${a.email}','${b.email}'));
      CREATE POLICY td2_auth_case_insert ON public."user" FOR INSERT TO td2_auth_app_runtime
        WITH CHECK (email IN ('${a.email}','${b.email}'));
      CREATE POLICY td2_auth_case_read ON public.trip FOR SELECT TO td2_auth_app_runtime
        USING (id IN (${tripFilter}));`)
    for (const table of tables.slice(1)) {
      await owner.query(`CREATE POLICY td2_auth_case_read ON public."${table}" FOR SELECT TO td2_auth_app_runtime
        USING ("tripId" IN (${tripFilter}))`)
    }
    if (mediaCampaign) {
      failedCommand = 'PRIVILEGE_GRANT_STORAGE'
      await owner.query(`GRANT UPDATE ("coverStoragePath","updatedAt") ON public.trip TO td2_auth_app_runtime;
        GRANT SELECT ON public."photoContestSubmission" TO td2_auth_app_runtime;
        CREATE POLICY td2_storage_case_update ON public.trip FOR UPDATE TO td2_auth_app_runtime
          USING (id IN (${tripFilter})) WITH CHECK (id IN (${tripFilter}));
        CREATE POLICY td2_storage_case_submission ON public."photoContestSubmission" FOR SELECT TO td2_auth_app_runtime
          USING ("tripId" IN (${tripFilter}));`)
    }
    if (privacy) {
      failedCommand = 'PRIVILEGE_GRANT_PRIVACY'
      await privacy.grant()
    }
    failedCommand = 'PRIVILEGE_COMMIT'
    await owner.query('COMMIT')
    accessGranted = true
  } catch (error) {
    await owner.query('ROLLBACK')
    throw error
  }

  failedCommand = 'PRIVILEGE_RUNTIME_CONNECT'
  await app.connect()
  appConnected = true
  failedCommand = 'PRIVILEGE_RUNTIME_READBACK'
  const {rows:[permissions]} = await app.query(`SELECT current_user='td2_auth_app_runtime'
    AND session_user=current_user AND current_database()='tripdex_auth_storage'
    AND NOT has_database_privilege(current_user,'postgres','CONNECT')
    AND NOT has_schema_privilege(current_user,'public','CREATE')
    AND has_table_privilege(current_user,'public."user"','SELECT')
    AND has_table_privilege(current_user,'public."user"','INSERT')
    AND NOT has_table_privilege(current_user,'public."user"','UPDATE')
    AND has_column_privilege(current_user,'public."user"','profileVisibility','UPDATE') = ${privacyOnly}
    AND NOT has_table_privilege(current_user,'public."user"','DELETE')
    AND NOT has_table_privilege(current_user,'public.trip','INSERT')
    AND NOT has_table_privilege(current_user,'public.trip','DELETE')
    AND NOT has_column_privilege(current_user,'public.trip','title','UPDATE')
    AND has_column_privilege(current_user,'public.trip','coverStoragePath','UPDATE') = ${mediaCampaign}
    AND (SELECT NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb) FROM pg_roles WHERE rolname=current_user)
    AS minimal,
    has_table_privilege(current_user,'public."photoContestSubmission"','SELECT') AS submission_select`)
  const runtimeIssue = baseRuntimePrivilegeIssue(permissions,{storageOnly,privacyOnly})
  if (runtimeIssue) throw Object.assign(Error(),{code:runtimeIssue})
  if (privacy) await privacy.verifyRuntime(app)
  failedCommand = null
  if (privilegesOnly) {
    record('TEST_PRIVILEGES','PASS')
  } else {
    phase = 'NEST_READY'
    nest = launch(['node','dist/main.js'],work+'/apps/api',apiEnv)
    await ready(nest,'http://localhost:3001/me',401)

    phase = privacyOnly ? 'PRIVACY_ACCOUNT_SETUP' : storageOnly ? 'STORAGE_ACCOUNT_SETUP' : browserOnly ? 'BROWSER_ACCOUNT_SETUP' : 'AUTH_SIGNUP_LOGIN'
    authStarted = true
    for (const account of accounts) {
      const signup = await auth('/signup',{method:'POST',
        body:{email:account.email,password:account.password,data:{username:initialized ? account.username : a.username}}})
      account.authId = signup.data?.user?.id
      verify(signup.status===200 && typeof account.authId==='string')
      const login = await auth('/token?grant_type=password',{method:'POST',
        body:{email:account.email,password:account.password}})
      verify(login.status===200 && login.data?.user?.id===account.authId && typeof login.data?.access_token==='string')
      account.token = login.data.access_token
    }
    verify(a.authId !== b.authId)
    if (initialized) {
      for (const account of accounts) {
        const {status,data} = await me(account.token)
        verify(status===200 && data?.username===account.username && typeof data.id==='string')
        account.appId = data.id
      }
      verify(a.appId !== b.appId)
    } else {
      record('AUTH_SIGNUP_LOGIN','PASS')
      phase = 'HTTP_SCENARIOS'
      const count = async authId => Number((await app.query('SELECT count(*) FROM public."user" WHERE "supabaseAuthId"=$1',[authId])).rows[0].count)
      verify(await httpSuite({a,b,key,auth,count,record}))
    }

    phase = 'PRIVATE_FIXTURES'
    await owner.query('BEGIN')
    try {
      await owner.query(`INSERT INTO public.country (id,iso2,iso3,name,slug,"continentCode","updatedAt")
        VALUES($1,'ZZ','ZZZ','TD2 synthetic country',$1,'AS',now())`,[country])
      const fixtures = mediaCampaign
        ? [...storageTrips.values()].map(tripId=>({tripId,appId:a.appId,title:a.title})) : accounts
      if (witnessTrip) fixtures.push({tripId:witnessTrip,appId:b.appId,title:b.title})
      for (const account of fixtures) {
        await owner.query(`INSERT INTO public.trip (id,"userId",title,"startDate",visibility,"updatedAt")
          VALUES($1,$2,$3,'2020-01-01T00:00:00Z','private',now())`,[account.tripId,account.appId,account.title])
        await owner.query(`INSERT INTO public."tripCountry" ("tripId","countryId",position) VALUES($1,$2,0)`,[account.tripId,country])
      }
      await owner.query('COMMIT')
    } catch (error) {
      await owner.query('ROLLBACK')
      throw error
    }

    if (privacy) {
      phase = 'PRIVACY_SCENARIOS'
      verify(await privacySuite({a,b,owner,trips:storageTrips,witnessTrip,contests,country,record,clearPair:privacy.clearPair,selected:mediaLabels}))
    } else if (storageOnly) {
      phase = 'STORAGE_SCENARIOS'
      const readTrip = async tripId => (await owner.query(
        'SELECT "userId","coverStoragePath","updatedAt" FROM public.trip WHERE id=$1',[tripId])).rows[0]
      verify(await storageSuite({a,b,anon,admin,trips:storageTrips,readTrip,record}))
    } else {
      phase = 'NUXT_READY'
      nuxt = launch(['node','.output/server/index.mjs'],work+'/apps/web',webEnv)
      await ready(nuxt,'http://localhost:3000/login',200)
      phase = 'BROWSER_SCENARIOS'
      const data = Object.fromEntries(accounts.map((account,i)=>[i===0?'a':'b',
        {email:account.email,password:account.password,title:account.title,tripId:account.tripId}]))
      let output, browserError
      try {
        output = command('BROWSER_SCENARIOS','runuser',['-u','pwuser','--','/usr/bin/env','-i','PATH=/usr/bin:/bin:/usr/local/bin',
          'HOME=/home/pwuser','CI=true','PLAYWRIGHT_BROWSERS_PATH=/ms-playwright','node','auth-local/browser-runner.mjs'],work,env,JSON.stringify(data))
      } catch (error) {
        browserError = error
        output = String(error.stdout ?? '')
      }
      failedCommand = 'BROWSER_SCENARIOS'
      const rows = new Map()
      for (const line of output.split(/\r?\n/).filter(line=>line.startsWith('TD2_BROWSER '))) {
        try {
          const {scenario,status} = JSON.parse(line.slice(12))
          if (['SESSION_SWITCH','LATE_SESSION_RESPONSE'].includes(scenario) && ['PASS','FAIL'].includes(status) && !rows.has(scenario)) {
            rows.set(scenario,status)
          } else throw Error()
        } catch {
          throw browserError ?? Object.assign(Error(),{code:'PLAYWRIGHT_REPORT_INVALID'})
        }
      }
      for (const [scenario,status] of rows) record(scenario,status)
      if (browserError) throw browserError
      if (rows.size!==2 || [...rows.values()].some(status=>status!=='PASS')) {
        throw Object.assign(Error(),{code:'PLAYWRIGHT_REPORT_INVALID'})
      }
      failedCommand = null
    }
  }
  phase = 'COMPLETE'
} catch (error) {
  failure = failureDiagnostic(phase,failedCommand,error,work)
} finally {
  try {
    await stop(nuxt)
    await stop(nest)
    if (appConnected) await app.end()
    if (!ownerConnected) {
      cleanupFailure = 'OWNER_NOT_CONNECTED'
      throw Error('CLEANUP_PREREQUISITE_NOT_MET')
    }
    if (!accessGranted) {
      cleanupFailure = 'FIXTURE_ACCESS_NOT_GRANTED'
      throw Error('CLEANUP_PREREQUISITE_NOT_MET')
    }
    if (mediaCampaign && a.appId) storageCleanup = await cleanStorage({anon,admin,ownerId:a.appId,trips:cleanupTrips})
    await owner.query('BEGIN')
    try {
      if (privacy) await privacy.cleanup({removeFixtures:!privilegesOnly})
      const ids = tripIds
      const emails = accounts.map(account=>account.email)
      if (!privilegesOnly) {
        // No broad fixture sweeps: every deletion uses campaign IDs or exact emails.
        await owner.query('DELETE FROM public."tripCountry" WHERE "tripId"=ANY($1::text[]) AND "countryId"=$2',[ids,country])
        await owner.query('DELETE FROM public.trip WHERE id=ANY($1::text[]) AND title=ANY($2::text[])',[ids,accounts.map(a=>a.title)])
        await owner.query('DELETE FROM public."user" WHERE email=ANY($1::text[])',[emails])
        await owner.query('DELETE FROM public.country WHERE id=$1 AND slug=$1',[country])
      }
      const {rows:[state]} = await owner.query(`SELECT NOT EXISTS(SELECT 1 FROM public."user" WHERE email=ANY($1::text[]))
        AND NOT EXISTS(SELECT 1 FROM public.trip WHERE id=ANY($2::text[]))
        AND NOT EXISTS(SELECT 1 FROM public."tripCountry" WHERE "tripId"=ANY($2::text[]))
        AND NOT EXISTS(SELECT 1 FROM public.country WHERE id=$3) AS absent`,[emails,ids,country])
      verify(state.absent)
      for (const table of [...tables,'user']) await owner.query(`DROP POLICY td2_auth_case_read ON public."${table}"`)
      await owner.query(`DROP POLICY td2_auth_case_insert ON public."user";
        REVOKE SELECT, INSERT ON public."user" FROM td2_auth_app_runtime;
        REVOKE SELECT ON public.country, public.trip, public."tripCountry", public."tripCity", public."tripPlace" FROM td2_auth_app_runtime;
        REVOKE SELECT ON prisma_contract.marker FROM td2_auth_app_runtime;
        REVOKE USAGE ON SCHEMA prisma_contract FROM td2_auth_app_runtime;
        REVOKE USAGE ON SCHEMA public FROM td2_auth_app_runtime;`)
      if (mediaCampaign) {
        await owner.query(`DROP POLICY td2_storage_case_update ON public.trip;
          DROP POLICY td2_storage_case_submission ON public."photoContestSubmission";
          REVOKE UPDATE ("coverStoragePath","updatedAt") ON public.trip FROM td2_auth_app_runtime;
          REVOKE SELECT ON public."photoContestSubmission" FROM td2_auth_app_runtime;`)
      }
      if (privacy) await privacy.check()
      await owner.query('COMMIT')
    } catch (error) {
      await owner.query('ROLLBACK')
      throw error
    }
    if (authStarted) {
      for (const account of accounts) {
        verify(typeof account.authId==='string' && /^[a-f0-9-]{36}$/.test(account.authId))
        const path = '/admin/users/'+account.authId
        const current = await auth(path,{adminKey:admin})
        verify(current.status===200 && (current.data?.email ?? current.data?.user?.email)===account.email)
        const removed = await auth(path,{method:'DELETE',adminKey:admin})
        verify([200,204].includes(removed.status))
      }
    }
    clean = true
  } catch {
    cleanupFailure ??= 'CLEANUP_OPERATION_FAILED'
  }
  finally {
    if (ownerConnected) await owner.end().catch(()=>{
      clean = false
      cleanupFailure = 'CLEANUP_OPERATION_FAILED'
    })
  }
  console.log('TD2_AUTH_RESULT '+JSON.stringify({
    id,phase,results,clean,failure,cleanupFailure,storageCleanup,authIds:accounts.map(account=>account.authId).filter(Boolean)
  }))
}
