import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchesKnownChokidarEdges, matchesKnownChokidarReport, npmFailure, runChecks } from './runner-check.mjs'

test('reports independent checks after a failure without exposing third-party errors', async () => {
  const messages = []
  const result = await runChecks([
    {name:'node', run() {}},
    {name:'sharp', run() { throw Error('https://secret.test/user?token=hidden') }},
    {name:'chromium', run() {}}
  ], message => messages.push(message))
  assert.equal(result,false)
  assert.deepEqual(messages,['PASS node','FAIL sharp UNEXPECTED_PROBE_ERROR','PASS chromium'])
})

test('does not execute checks whose prerequisite failed', async () => {
  const messages = []
  let executed = false
  await runChecks([
    {name:'lockfile', run() { throw Error('invalid') }},
    {name:'sharp', after:['lockfile'], run() { executed = true }}
  ], message => messages.push(message))
  assert.equal(executed,false)
  assert.equal(messages[1],'FAIL sharp PREREQUISITE_FAILED')
})

test('reports success when all checks pass', async () => {
  assert.equal(await runChecks([{name:'node', run() {}}], () => {}),true)
})

test('classifies npm graph failures without exposing dependency paths', () => {
  const error = {stdout:JSON.stringify({problems:['missing: path/secret@1']})}
  assert.equal(npmFailure(error),'NPM_GRAPH_MISSING')
  assert.equal(npmFailure({stdout:'private raw text'}),'NPM_LS_FAILED')
  assert.equal(npmFailure({code:'ETIMEDOUT'}),'NPM_TIMEOUT')
})

const consumers = [
  ['node_modules/@angular-devkit/schematics-cli/node_modules/@angular-devkit/core','19.2.27'],
  ['node_modules/@angular-devkit/schematics/node_modules/@angular-devkit/core','19.2.27'],
  ['node_modules/@nestjs/schematics/node_modules/@angular-devkit/core','19.2.24']
]
function evidence() {
  const resolved = {name:'chokidar', version:'5.0.0', location:'node_modules/chokidar'}
  const lock = {packages:{[resolved.location]:{version:resolved.version}}}
  const nodes = consumers.map(([location, version]) => {
    const pkg = {peerDependencies:{chokidar:'^4.0.0'},peerDependenciesMeta:{chokidar:{optional:true}}}
    lock.packages[location] = {...structuredClone(pkg),version}
    const from = {location,version,name:'@angular-devkit/core',package:pkg}
    const edge = {name:'chokidar',error:'INVALID',type:'peerOptional',optional:true,spec:'^4.0.0',from,to:{...resolved}}
    from.edgesOut = new Map([['chokidar',edge]])
    return from
  })
  const error = {status:1,signal:null,stdout:JSON.stringify({error:{code:'ELSPROBLEMS'},
    problems:['invalid: chokidar@5.0.0 /suite/node_modules/chokidar']})}
  return {lock,nodes,error}
}

test('known debt requires the exact npm report and all three locked edges', () => {
  const {lock,nodes,error} = evidence()
  assert.equal(matchesKnownChokidarReport(error),true)
  assert.equal(matchesKnownChokidarEdges(lock,nodes),true)
})

test('rejects alternate npm reports, exit codes, and extra problems', () => {
  const {error} = evidence()
  assert.equal(matchesKnownChokidarReport({...error,status:2}),false)
  assert.equal(matchesKnownChokidarReport({...error,stdout:'truncated'}),false)
  for (const change of [
    report => report.error.code = 'EACCES',
    report => report.problems.push('missing: some-package@1.0.0'),
    report => report.problems[0] = 'invalid: chokidar@5.0.0 /suite/apps/api/node_modules/chokidar'
  ]) {
    const report = JSON.parse(error.stdout)
    change(report)
    assert.equal(matchesKnownChokidarReport({...error,stdout:JSON.stringify(report)}),false)
  }
})

test('rejects missing, duplicate, or unrelated invalid edges', () => {
  const {lock,nodes} = evidence()
  assert.equal(matchesKnownChokidarEdges(lock,nodes.slice(1)),false)
  assert.equal(matchesKnownChokidarEdges(lock,[...nodes,nodes[0]]),false)
  nodes[0].edgesOut.set('other',{error:'MISSING',name:'other'})
  assert.equal(matchesKnownChokidarEdges(lock,nodes),false)
})

test('rejects any changed version, location, peer range or optional marker', () => {
  for (const change of [
    ({nodes}) => nodes[0].version = '19.2.28',
    ({nodes}) => nodes[0].edgesOut.get('chokidar').to.location = 'apps/api/node_modules/chokidar',
    ({nodes}) => nodes[0].edgesOut.get('chokidar').to.version = '5.0.1',
    ({nodes}) => nodes[0].edgesOut.get('chokidar').spec = '^4.0.1',
    ({nodes}) => nodes[0].edgesOut.get('chokidar').optional = false,
    ({nodes}) => nodes[0].package.peerDependenciesMeta.chokidar.optional = false,
    ({lock,nodes}) => lock.packages[nodes[0].location].peerDependencies.chokidar = '^4.0.1',
    ({lock,nodes}) => lock.packages[nodes[0].location].peerDependenciesMeta.chokidar.optional = false,
    ({lock}) => lock.packages['node_modules/chokidar'].version = '5.0.1'
  ]) {
    const sample = evidence()
    change(sample)
    assert.equal(matchesKnownChokidarEdges(sample.lock,sample.nodes),false)
  }
})
