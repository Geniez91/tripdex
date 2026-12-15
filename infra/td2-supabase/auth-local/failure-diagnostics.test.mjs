import assert from 'node:assert/strict'
import {test} from 'node:test'
import {failureDiagnostic, isFailureDiagnostic} from './failure-diagnostics.mjs'

test('preserves build location and safe diagnostic codes without forwarding raw output', () => {
  const failure = failureDiagnostic('SOURCE_BUILD', 'API_BUILD', {
    status: 1,
    stdout: Buffer.from('token=do-not-print'),
    stderr: Buffer.from('src/service.ts: error TS2322: private source; ERR_PACKAGE_PATH_NOT_EXPORTED')
  })

  assert.deepEqual(failure, {
    phase: 'SOURCE_BUILD',
    command: 'API_BUILD',
    kind: 'PROCESS_EXIT',
    exitCode: 1,
    diagnosticCodes: ['TS2322', 'ERR_PACKAGE_PATH_NOT_EXPORTED']
  })
  assert.equal(JSON.stringify(failure).includes('do-not-print'), false)
  assert.equal(isFailureDiagnostic(failure), true)
})

test('limits spawn diagnostics to known system codes', () => {
  const failure = failureDiagnostic('SOURCE_BUILD', 'WEB_BUILD', {
    code: 'ENOENT',
    message: 'private path and credentials'
  })

  assert.deepEqual(failure, {
    phase: 'SOURCE_BUILD',
    command: 'WEB_BUILD',
    kind: 'SPAWN_FAILURE',
    systemCode: 'ENOENT',
    diagnosticCodes: []
  })
  assert.equal(isFailureDiagnostic({...failure, raw: 'private'}), false)
})

test('reports relative ENOENT paths from the workspace and installed suite', () => {
  const workspace = '/tmp/td2-auth-0123456789ab'
  const failure = failureDiagnostic('SOURCE_BUILD','WEB_BUILD',{
    status:1,
    stderr:[
      `\u001b[31mERROR\u001b[0m ENOENT: no such file or directory, mkdir '${workspace}/apps/web/node_modules/.cache'`,
      "ENOENT: no such file or directory, open '/suite/node_modules/example/package.json'",
      `ENOENT: no such file or directory, mkdir '${workspace}/apps/web/node_modules/.cache'`,
      `ENOENT: no such file or directory, open '${workspace}/apps/web/.env.local'`,
      `ENOENT: no such file or directory, open '${workspace}/apps/web/../../private.json'`,
      "ENOENT: no such file or directory, open '/home/account/private.json'"
    ].join('\n')
  },workspace)
  assert.deepEqual(failure.missingPaths,['apps/web/node_modules/.cache','node_modules/example/package.json'])
  assert.equal(isFailureDiagnostic(failure),true)
  assert.equal(isFailureDiagnostic({...failure, missingPaths:['/home/account/private.json']}),false)
  assert.equal(isFailureDiagnostic({...failure, missingPaths:['apps/web/.env.local']}),false)
  assert.equal(isFailureDiagnostic({...failure, diagnosticCodes:[]}),false)
})

test('preserves the Playwright exit status and only recognized browser codes', () => {
  const failure = failureDiagnostic('BROWSER_SCENARIOS','BROWSER_SCENARIOS',{
    status:1,
    stderr:'MODULE_NOT_FOUND PLAYWRIGHT_STARTUP_FAILED PLAYWRIGHT_PRIVATE_DETAILS secret'
  })
  assert.deepEqual(failure,{
    phase:'BROWSER_SCENARIOS', command:'BROWSER_SCENARIOS', kind:'PROCESS_EXIT', exitCode:1,
    diagnosticCodes:['MODULE_NOT_FOUND','PLAYWRIGHT_STARTUP_FAILED']
  })
  assert.equal(isFailureDiagnostic(failure),true)
})
