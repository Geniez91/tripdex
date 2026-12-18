const commands = new Set([
  'API_BUILD',
  'WEB_BUILD',
  'PRISMA_INIT_DRY_RUN',
  'PRISMA_INIT',
  'PRISMA_VERIFY',
  'BROWSER_SCENARIOS',
  'PRIVILEGE_BASELINE',
  'PRIVILEGE_GRANT_BASE',
  'PRIVILEGE_GRANT_STORAGE',
  'PRIVILEGE_GRANT_PRIVACY',
  'PRIVILEGE_COMMIT',
  'PRIVILEGE_RUNTIME_CONNECT',
  'PRIVILEGE_RUNTIME_READBACK',
  'UNCLASSIFIED'
])
const kinds = new Set(['COMMAND_ERROR', 'PROCESS_EXIT', 'SIGNAL', 'SPAWN_FAILURE', 'TIMEOUT'])
const systemCodes = new Set(['EACCES', 'ENOBUFS', 'ENOENT', 'ENOSPC', 'EPERM', 'ETIMEDOUT'])
const signals = new Set(['SIGABRT', 'SIGBUS', 'SIGFPE', 'SIGILL', 'SIGINT', 'SIGKILL', 'SIGSEGV', 'SIGTERM'])
const diagnosticCodes = new Set([
  'ELIFECYCLE',
  'ERR_MODULE_NOT_FOUND',
  'ERR_PACKAGE_PATH_NOT_EXPORTED',
  'ERR_REQUIRE_ESM',
  'ERR_UNKNOWN_FILE_EXTENSION',
  'ERR_UNSUPPORTED_DIR_IMPORT',
  'MODULE_NOT_FOUND',
  'PLAYWRIGHT_ASSERTION_FAILED',
  'PLAYWRIGHT_TEST_TIMEOUT',
  'PLAYWRIGHT_STARTUP_FAILED',
  'PLAYWRIGHT_BROWSER_MISSING',
  'PLAYWRIGHT_NO_TESTS',
  'PLAYWRIGHT_REPORT_INVALID',
  'PRIVACY_RELATIONS_MISMATCH',
  'PRIVACY_RLS_MISMATCH',
  'PRIVACY_RUNTIME_GRANTS_PRESENT',
  'PRIVACY_POLICIES_PRESENT',
  'PRIVACY_BASE_GRANTS_MISMATCH',
  'RUNTIME_BASE_PRIVILEGES_MISMATCH',
  'RUNTIME_SUBMISSION_SELECT_MISMATCH',
  'PRIVACY_RUNTIME_ACL_MISMATCH'
])
const diagnosticCodePattern = /\b(TS\d{4,5}|P\d{4}|ERR_[A-Z0-9_]+|SQLSTATE[ _][0-9A-Z]{5}|PLAYWRIGHT_[A-Z_]+|ELIFECYCLE|ENOENT|ENOSPC|EACCES|EPERM|ECONNRESET|ENOTFOUND|ETIMEDOUT|MODULE_NOT_FOUND)\b/g

const missingPathPattern = /\bENOENT\b[^\r\n]*?\b(?:open|scandir|lstat|stat|spawn|readlink|realpath|mkdir|access|unlink|chdir)\s+(['"])([^'"\r\n]+)\1/g

function isSafeMissingPath(path) {
  return typeof path === 'string' && path.length <= 180
    && /^(?:(?:apps\/(?:api|web)|node_modules|data)\/)[A-Za-z0-9@._/-]+$/.test(path)
    && path.split('/').every(part => part && !/^\.{1,2}$|^\.env|^\.npmrc$|^\.git$|^\.local$|\.(?:pem|key|p12)$/i.test(part))
}

function missingPaths(output, workspace, error) {
  if (!workspace) return []
  const cleanOutput = output.replace(/\x1b\[[0-9;]*m/g,'')
  const paths = [...cleanOutput.matchAll(missingPathPattern)].map(match => match[2])
  if (error?.code === 'ENOENT' && typeof error.path === 'string') paths.push(error.path)
  const relative = paths.flatMap(path => {
    for (const root of [workspace,'/suite']) {
      if (path.startsWith(root+'/')) return [path.slice(root.length+1)]
    }
    return []
  })
  return [...new Set(relative.filter(isSafeMissingPath))].slice(0,4)
}

export function failureDiagnostic(phase, command, error, workspace) {
  const status = Number.isInteger(error?.status) && error.status >= 0 && error.status <= 255
    ? error.status : undefined
  const signal = signals.has(error?.signal) ? error.signal : undefined
  const systemCode = systemCodes.has(error?.code) ? error.code : undefined
  const output = [error?.stdout, error?.stderr]
    .map(value => typeof value === 'string' ? value : Buffer.isBuffer(value) ? value.toString('utf8') : '')
    .join('\n')
  const foundCodes = [...output.matchAll(diagnosticCodePattern)].map(([, code]) => code.replace(' ', '_'))
  if (diagnosticCodes.has(error?.code)) foundCodes.push(error.code)
  if (typeof error?.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code)) foundCodes.push('SQLSTATE_' + error.code)
  const safeCodes = foundCodes.filter(code => /^TS\d{4,5}$/.test(code)
    || /^P\d{4}$/.test(code) || /^SQLSTATE_[0-9A-Z]{5}$/.test(code) || diagnosticCodes.has(code)
    || systemCodes.has(code) || ['ECONNRESET', 'ENOTFOUND'].includes(code))
  const safeDiagnosticCodes = [...new Set(safeCodes)].slice(0, 8)
  const paths = safeDiagnosticCodes.includes('ENOENT') || systemCode === 'ENOENT'
    ? missingPaths(output,workspace,error) : []

  return {
    phase: /^[A-Z_]{1,48}$/.test(phase) ? phase : 'UNKNOWN',
    command: commands.has(command) ? command : 'UNCLASSIFIED',
    kind: error?.code === 'ETIMEDOUT' ? 'TIMEOUT'
      : signal ? 'SIGNAL'
        : status !== undefined ? 'PROCESS_EXIT'
          : systemCode ? 'SPAWN_FAILURE' : 'COMMAND_ERROR',
    ...(status !== undefined ? {exitCode: status} : {}),
    ...(signal ? {signal} : {}),
    ...(systemCode ? {systemCode} : {}),
    ...(paths.length ? {missingPaths:paths} : {}),
    diagnosticCodes: safeDiagnosticCodes
  }
}

export function isFailureDiagnostic(value) {
  return value !== null && typeof value === 'object'
    && /^[A-Z_]{1,48}$/.test(value.phase)
    && commands.has(value.command)
    && kinds.has(value.kind)
    && (value.exitCode === undefined || Number.isInteger(value.exitCode) && value.exitCode >= 0 && value.exitCode <= 255)
    && (value.signal === undefined || signals.has(value.signal))
    && (value.systemCode === undefined || systemCodes.has(value.systemCode))
    && Array.isArray(value.diagnosticCodes)
    && value.diagnosticCodes.length <= 8
    && value.diagnosticCodes.every(code => /^TS\d{4,5}$/.test(code)
      || /^P\d{4}$/.test(code) || /^SQLSTATE_[0-9A-Z]{5}$/.test(code)
      || diagnosticCodes.has(code) || systemCodes.has(code) || ['ECONNRESET', 'ENOTFOUND'].includes(code))
    && (value.missingPaths === undefined || ((value.systemCode === 'ENOENT' || value.diagnosticCodes.includes('ENOENT'))
      && Array.isArray(value.missingPaths) && value.missingPaths.length > 0 && value.missingPaths.length <= 4
      && value.missingPaths.every(isSafeMissingPath)))
    && Object.keys(value).every(key => ['phase', 'command', 'kind', 'exitCode', 'signal', 'systemCode', 'diagnosticCodes', 'missingPaths'].includes(key))
}
