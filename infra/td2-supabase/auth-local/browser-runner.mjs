import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { failureDiagnostic } from './failure-diagnostics.mjs'

const list = process.argv[2] === '--list'
const fixtureJson = list ? '{}' : readFileSync(0,'utf8')
const result = spawnSync(process.execPath,[
  'auth-local/node_modules/@playwright/test/cli.js','test','--config','auth-local/playwright.config.ts',
  ...(list ? ['--list','--reporter=list'] : [])
],{env:{...process.env,TD2_BROWSER_FIXTURES:fixtureJson},encoding:'utf8',timeout:120_000,maxBuffer:4*1024*1024})

const stdout = result.stdout ?? ''
for (const line of stdout.split(/\r?\n/)) {
  if (line.startsWith('TD2_BROWSER ')) console.log(line)
}

if (list && result.status === 0) {
  const scenarios = ['SESSION_SWITCH','LATE_SESSION_RESPONSE']
  if (scenarios.every(label => stdout.split(/\r?\n/).some(line => line.trim().endsWith(' › '+label)))) {
    console.log(JSON.stringify({status:'PASS',scenarios}))
  } else {
    console.error('PLAYWRIGHT_REPORT_INVALID')
    process.exitCode = 1
  }
}

if (result.status !== 0) {
  const failure = failureDiagnostic('BROWSER_SCENARIOS','BROWSER_SCENARIOS',result.error ?? result,process.cwd())
  const output = [stdout,result.stderr].join('\n')
  // Only fixed codes leave this process. Playwright errors can include credentials or private UI text.
  if (/Cannot find module|Cannot find package/.test(output)) console.error('MODULE_NOT_FOUND')
  if (/Executable doesn.t exist/.test(output)) console.error('PLAYWRIGHT_BROWSER_MISSING')
  if (/No tests found/.test(output)) console.error('PLAYWRIGHT_NO_TESTS')
  if (!failure.diagnosticCodes.length && !/^TD2_BROWSER /m.test(stdout)) console.error('PLAYWRIGHT_STARTUP_FAILED')
  console.error([...failure.diagnosticCodes,failure.systemCode ?? ''].join(' '))
  process.exitCode = result.status ?? 1
}
