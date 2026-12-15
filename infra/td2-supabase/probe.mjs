import net from 'node:net'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const expectedBucket = {id:'trip-covers', name:'trip-covers', public:false,
  file_size_limit:5242880, allowed_mime_types:['image/jpeg','image/png','image/webp']}

export async function ensureBucket(request, createIfMissing) {
  let response = await request('/trip-covers')
  if (createIfMissing && [400,404].includes(response.status)) {
    const body = await response.json().catch(() => null)
    const appStatus = body?.statusCode ?? body?.status
    const missing = (body?.code ?? body?.error) === 'NoSuchBucket'
      && (appStatus === 404 || appStatus === '404')
    if (missing) {
      response = await request('', {method:'POST', body:JSON.stringify(expectedBucket)})
      if (!response.ok) throw Error('LOCAL_PROBE_BUCKET_REFUSED')
      response = await request('/trip-covers')
    }
  }
  if (!response.ok) throw Error('LOCAL_PROBE_BUCKET_REFUSED')
  const data = await response.json()
  if (data.id !== expectedBucket.id || data.public !== false || data.file_size_limit !== expectedBucket.file_size_limit
      || !Array.isArray(data.allowed_mime_types)
      || [...data.allowed_mime_types].sort().join() !== expectedBucket.allowed_mime_types.join()) {
    throw Error('LOCAL_PROBE_BUCKET_INVALID')
  }
}

async function main() {
  const [mode, host] = process.argv.slice(2)
  try {
    if (mode === 'isolated') {
      if (!net.isIPv4(host)) throw Error()
      const routes = await readFile('/proc/net/route', 'utf8')
      if (routes.trim().split('\n').slice(1).some(row => row.trim().split(/\s+/)[1] === '00000000')) throw Error()
      const ipv6 = await readFile('/proc/net/ipv6_route', 'utf8')
      if (ipv6.trim().split('\n').filter(Boolean).some(row => {
        const fields = row.trim().split(/\s+/)
        return /^0{32}$/.test(fields[0]) && fields[1] === '00' && fields.at(-1) !== 'lo'
      })) throw Error()
      await new Promise((resolve, reject) => {
        const socket = net.createConnection({host, port: 8080, timeout: 2000})
        socket.once('connect', () => { socket.destroy(); reject(Error()) })
        socket.once('timeout', () => { socket.destroy(); resolve() })
        socket.once('error', error => {
          if (['ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT', 'ECONNREFUSED'].includes(error.code)) resolve()
          else reject(error)
        })
      })
    } else if (mode === 'ready') {
      const targets = {
        auth: 'http://gateway:8000/auth/v1/health',
        storage: 'http://gateway:8000/storage/v1/status',
        rest: 'http://rest:3000/'
      }
      const url = targets[host]
      if (!url || !Object.hasOwn(targets,host)) throw Error('LOCAL_PROBE_MODE_INVALID')
      let response
      try { response = await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(3000)}) }
      catch (error) {
        if (error.name === 'TimeoutError' || ['ECONNREFUSED','ECONNRESET','EAI_AGAIN','ENOTFOUND','UND_ERR_SOCKET'].includes(error.cause?.code)) {
          console.log('PENDING')
          process.exit(0)
        }
        throw Error('LOCAL_PROBE_' + host.toUpperCase() + '_UNAVAILABLE')
      }
      if ([502,503,504].includes(response.status)) {
        console.log('PENDING')
        process.exit(0)
      }
      if (!response.ok) throw Error('LOCAL_PROBE_' + host.toUpperCase() + '_REFUSED')
    } else if (mode === 'bootstrap-bucket' || mode === 'verify-bucket') {
      const health = await fetch('http://gateway:8000/auth/v1/health', {
        redirect: 'error', signal: AbortSignal.timeout(5000)
      })
      if (!health.ok) throw Error('LOCAL_PROBE_AUTH_UNAVAILABLE')
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY
      if (!key || process.env.SUPABASE_URL !== 'http://gateway:8000') throw Error('LOCAL_PROBE_AUTHORIZATION_INVALID')
      const headers = {authorization: 'Bearer ' + key, apikey: key, 'content-type': 'application/json'}
      const request = (path, opts) => fetch('http://gateway:8000/storage/v1/bucket' + path,
        {headers, redirect: 'error', signal: AbortSignal.timeout(5000), ...opts})
      await ensureBucket(request, mode === 'bootstrap-bucket')
    } else throw Error()
    console.log('PASS')
  } catch (error) {
    const fallback = mode === 'isolated' ? 'LOCAL_PROBE_EGRESS_FAILED' : 'LOCAL_PROBE_BUCKET_FAILED'
    console.error(/^LOCAL_PROBE_(AUTH|STORAGE|REST|EGRESS|BUCKET|AUTHORIZATION|MODE)_(UNAVAILABLE|REFUSED|INVALID|FAILED)$/.test(error.message) ? error.message : fallback)
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
