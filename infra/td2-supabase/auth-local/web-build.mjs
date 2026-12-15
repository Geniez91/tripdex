import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { failureDiagnostic } from './failure-diagnostics.mjs'

export const buildEnv = {PATH:process.env.PATH,HOME:'/tmp',CI:'true',NODE_ENV:'production',
  NUXT_TELEMETRY_DISABLED:'1',npm_config_offline:'true',PRISMA_TELEMETRY_DISABLED:'true',
  CHECKPOINT_DISABLE:'1',DOTENV_CONFIG_PATH:'/dev/null',DOTENV_CONFIG_QUIET:'true',DEV_AUTH_ENABLED:'false'}

export const webEnv = publishableKey => ({...buildEnv,HOST:'127.0.0.1',PORT:'3000',
  NUXT_PUBLIC_API_BASE:'http://localhost:3001',NUXT_PUBLIC_SUPABASE_URL:'http://gateway:8000',
  NUXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publishableKey})

export function buildWeb(workspace,publishableKey) {
  execFileSync('npm',['run','build'],{cwd:workspace+'/apps/web',env:webEnv(publishableKey),
    timeout:240_000,maxBuffer:12*1024*1024,encoding:'utf8',stdio:['ignore','pipe','pipe']})
  return existsSync(workspace+'/apps/web/.output/server/index.mjs')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === '--build-web-only') {
  const workspace = process.cwd()
  let result
  try {
    result = buildWeb(workspace,'build-only')
      ? {status:'PASS',artifact:'apps/web/.output/server/index.mjs'}
      : {status:'FAIL',code:'WEB_BUILD_ARTIFACT_MISSING'}
  } catch (error) {
    result = {status:'FAIL',failure:failureDiagnostic('SOURCE_BUILD','WEB_BUILD',error,workspace)}
  }
  console.log(JSON.stringify(result))
}
