import { createHmac, randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'

import { checkLocalAcl } from './qualify.mjs'

const directory = new URL('./.local/', import.meta.url)
const jwtSecret = randomBytes(32).toString('hex')
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
function jwt(role) {
  const issued = Math.floor(Date.now() / 1000)
  const data = encode({alg:'HS256',typ:'JWT'}) + '.' + encode({
    role, iss:'http://gateway:8000/auth/v1', iat:issued, exp:issued + 7 * 86400
  })
  return data + '.' + createHmac('sha256', jwtSecret).update(data).digest('base64url')
}

try {
  checkLocalAcl()
  const lines = ['DB','AUTH_DB','STORAGE_DB','REST_DB','APP_DB']
    .map(role => 'TD2_' + role + '_PASSWORD=' + randomBytes(24).toString('hex'))
  lines.push('TD2_JWT_SECRET=' + jwtSecret, 'TD2_ANON_KEY=' + jwt('anon'),
    'TD2_SERVICE_KEY=' + jwt('service_role'))
  writeFileSync(new URL('compose.env', directory), lines.join('\n') + '\n', {flag:'wx', mode:0o600})
  checkLocalAcl({secret:true})
  console.log('SYNTHETIC_ENV_CREATED')
} catch (error) {
  console.error(error.message === 'LOCAL_ACL_NOT_APPROVED' ? error.message : 'SYNTHETIC_ENV_NOT_CREATED')
  process.exitCode = 1
}
