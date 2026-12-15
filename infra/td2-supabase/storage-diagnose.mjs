const expectedUrl = 'http://gateway:8000'
const knownCodes = new Set([
  'NoSuchBucket', 'BucketNotFound', 'NotFound', 'not_found',
  'InvalidJWT', 'InvalidToken', 'AccessDenied', 'Unauthorized', 'Forbidden',
  'invalid_jwt', 'access_denied', 'InvalidRequest', 'InvalidParameter',
  'DatabaseError', 'InternalError', '42501', '42P01', '28P01'
])
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
let healthy = true

async function inspect(stage, url, authenticated = false, bucket = false) {
  try {
    const response = await fetch(url, {
      redirect:'manual', signal:AbortSignal.timeout(5000),
      headers:authenticated ? {authorization:'Bearer ' + key, apikey:key} : {}
    })
    let body
    if (response.headers.get('content-type')?.includes('application/json')) {
      try { body = await response.json() } catch { /* No raw body is reported. */ }
    } else await response.body?.cancel()
    const result = {stage, httpStatus:response.status}
    if (!response.ok) {
      const code = [body?.code, body?.error].find(value => knownCodes.has(value))
      const appStatus = Number(body?.statusCode ?? body?.status)
      result.errorCode = code ?? (body ? 'UNRECOGNIZED_JSON_ERROR' : 'NON_JSON_ERROR')
      if (Number.isInteger(appStatus) && appStatus >= 400 && appStatus <= 599) result.appStatus = appStatus
      if (bucket && ['NoSuchBucket','BucketNotFound'].includes(code)
          && (response.status === 404 || (response.status === 400 && appStatus === 404))) {
        result.bucket = 'ABSENT_CONFIRMED'
      } else healthy = false
    } else if (bucket) {
      const valid = body?.id === 'trip-covers' && body.public === false
        && body.file_size_limit === 5242880
        && Array.isArray(body.allowed_mime_types)
        && [...body.allowed_mime_types].sort().join() === 'image/jpeg,image/png,image/webp'
      result.bucket = valid ? 'PRESENT_COMPLIANT' : 'PRESENT_OR_RESPONSE_DRIFT'
      if (!valid) healthy = false
    }
    console.log(JSON.stringify(result))
  } catch {
    healthy = false
    console.log(JSON.stringify({stage,errorCode:'HTTP_REQUEST_FAILED'}))
  }
}

try {
  if (!key || process.env.SUPABASE_URL !== expectedUrl) throw Error()
  const [,payload] = key.split('.')
  const claims = JSON.parse(Buffer.from(payload,'base64url'))
  if (claims.role !== 'service_role' || !Number.isSafeInteger(claims.exp)
      || claims.exp <= Date.now() / 1000) throw Error()
  console.log(JSON.stringify({stage:'jwt-claims',status:'PASS',signature:'CHECKED_BY_STORAGE_REQUEST'}))
  await inspect('storage-direct-status','http://storage:5000/status')
  await inspect('storage-gateway-status',expectedUrl+'/storage/v1/status')
  await inspect('storage-bucket-list',expectedUrl+'/storage/v1/bucket',true)
  await inspect('bucket-direct-read','http://storage:5000/bucket/trip-covers',true,true)
  await inspect('bucket-gateway-read',expectedUrl+'/storage/v1/bucket/trip-covers',true,true)
  if (!healthy) process.exitCode = 1
} catch {
  console.error(JSON.stringify({stage:'jwt-claims',errorCode:'LOCAL_SERVICE_ROLE_INVALID'}))
  process.exitCode = 1
}
