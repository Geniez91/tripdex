import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('../', import.meta.url))
const project = 'tripdex-td2-auth-storage'
const env = Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => /^(path|systemroot|windir|temp|tmp|userprofile|appdata|localappdata|home|programfiles|programdata|PSExecutionPolicyPreference)$/i.test(name)))

export const campaignLock = here + '.local/auth-local.lock'

export function run(command, args, {cwd=here,input,timeout=120_000,maxBuffer=8*1024*1024}={}) {
  return execFileSync(command,args,{cwd,input,timeout,maxBuffer,env,windowsHide:true,
    stdio:[input ? 'pipe' : 'ignore','pipe','pipe']})
}

export const docker = (args, opts) => run('docker',['--context','desktop-linux',...args],opts)

function target(service) {
  const value = docker(['ps','-q','--no-trunc','--filter','label=com.docker.compose.project='+project,
    '--filter','label=com.docker.compose.service='+service]).toString().trim()
  if (!/^[a-f0-9]{64}$/.test(value)) throw Error()
  return value
}

export function attestTarget() {
  const contexts = JSON.parse(run('docker',['context','inspect','desktop-linux']))
  if (!Array.isArray(contexts) || contexts.length !== 1
    || contexts[0].Endpoints?.docker?.Host !== 'npipe:////./pipe/dockerDesktopLinuxEngine') throw Error()
  const db = target('db')
  const runner = target('runner')
  run(process.execPath,['qualify.mjs','attest'])
  if (db !== target('db') || runner !== target('runner')) throw Error()
  return {db, runner, sql: (database,input) => docker(
    ['exec','-i',db,'psql','-X','-qAt','-w','-v','ON_ERROR_STOP=1','-h','/var/run/postgresql','-U','supabase_admin','-d',database],
    {input}).toString().trim()}
}
