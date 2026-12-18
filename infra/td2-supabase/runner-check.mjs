import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, constants, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const requireSuite = createRequire('/suite/package.json')
const packages = ['@playwright/test', 'playwright', 'nuxt', 'sharp', 'esbuild',
  'rollup', 'lightningcss', '@prisma/orm-postgres']
class CheckFailure extends Error {}
function fail(code) { throw new CheckFailure(code) }

export function npmFailure(error) {
  if (error.code === 'ETIMEDOUT') return 'NPM_TIMEOUT'
  if (error.code === 'ENOENT') return 'NPM_EXECUTABLE_MISSING'
  if (error.code === 'ENOBUFS') return 'NPM_OUTPUT_LIMIT'
  try {
    const {problems} = JSON.parse(String(error.stdout))
    if (Array.isArray(problems)) {
      const known = ['missing', 'invalid', 'extraneous']
        .filter(type => problems.some(problem => typeof problem === 'string' && problem.startsWith(type + ':')))
      if (known.length === 1) return 'NPM_GRAPH_' + known[0].toUpperCase()
      if (known.length > 1) return 'NPM_GRAPH_MULTIPLE_PROBLEMS'
    }
  } catch { /* npm did not produce a readable graph */ }
  return 'NPM_LS_FAILED'
}

const knownDebt = Symbol('known-debt')
const chokidarLocation = 'node_modules/chokidar'
const knownConsumers = new Map([
  ['node_modules/@angular-devkit/schematics-cli/node_modules/@angular-devkit/core','19.2.27'],
  ['node_modules/@angular-devkit/schematics/node_modules/@angular-devkit/core','19.2.27'],
  ['node_modules/@nestjs/schematics/node_modules/@angular-devkit/core','19.2.24']
])

export function matchesKnownChokidarReport(error) {
  if (error.status !== 1 || error.signal || error.code) return false
  try {
    const report = JSON.parse(String(error.stdout))
    return report.error?.code === 'ELSPROBLEMS'
      && Array.isArray(report.problems) && report.problems.length === 1
      && report.problems[0] === 'invalid: chokidar@5.0.0 /suite/' + chokidarLocation
  } catch { return false }
}

export function matchesKnownChokidarEdges(lock, inventory) {
  if (lock.packages?.[chokidarLocation]?.version !== '5.0.0') return false
  const remaining = new Map(knownConsumers)
  for (const node of inventory) {
    for (const edge of node.edgesOut.values()) {
      if (!edge.error) continue
      const version = remaining.get(node.location)
      const entry = lock.packages[node.location]
      if (!version || edge.from !== node || node.name !== '@angular-devkit/core'
        || node.version !== version || entry?.version !== version
        || entry.peerDependencies?.chokidar !== '^4.0.0'
        || entry.peerDependenciesMeta?.chokidar?.optional !== true
        || node.package?.peerDependencies?.chokidar !== '^4.0.0'
        || node.package?.peerDependenciesMeta?.chokidar?.optional !== true
        || edge.error !== 'INVALID' || edge.type !== 'peerOptional' || edge.optional !== true
        || edge.name !== 'chokidar' || edge.spec !== '^4.0.0'
        || edge.to?.name !== 'chokidar' || edge.to.version !== '5.0.0'
        || edge.to.location !== chokidarLocation) return false
      remaining.delete(node.location)
    }
  }
  return remaining.size === 0
}

async function findNpm() {
  for (const dir of (process.env.PATH ?? '').split(':').filter(part => part.startsWith('/'))) {
    const candidate = dir + '/npm'
    try {
      await access(candidate, constants.X_OK)
      return await realpath(candidate)
    } catch { /* Continue through the runner's PATH. */ }
  }
  fail('NPM_EXECUTABLE_MISSING')
}

async function nativeCheck(name, verify) {
  try {
    await verify(requireSuite(name))
  } catch (error) {
    if (['MODULE_NOT_FOUND','ERR_MODULE_NOT_FOUND','ENOENT'].includes(error.code)) fail('MODULE_OR_BINARY_MISSING')
    if (error.code === 'ERR_DLOPEN_FAILED') fail('NATIVE_LIBRARY_LOAD_FAILED')
    fail('NATIVE_PROBE_FAILED')
  }
}

function checks(expectedDigest) {
  let lock
  return [
    {name:'node', run() {
      if (process.platform !== 'linux' || process.arch !== 'x64') fail('EXPECTED_LINUX_AMD64')
      const [major, minor] = process.versions.node.split('.').map(Number)
      if (!((major === 22 && minor >= 19) || (major === 24 && minor >= 11) || major >= 26)) fail('NODE_VERSION_UNSUPPORTED')
    }},
    {name:'lockfile', async run() {
      if (!/^[a-f0-9]{64}$/.test(expectedDigest ?? '')) fail('LOCK_DIGEST_ARGUMENT_INVALID')
      let raw
      try { raw = await readFile('/suite/package-lock.json') } catch { fail('LOCKFILE_UNREADABLE') }
      if (createHash('sha256').update(raw).digest('hex') !== expectedDigest) fail('LOCK_DIGEST_MISMATCH')
      try { lock = JSON.parse(raw) } catch { fail('LOCK_JSON_INVALID') }
      if (!lock?.packages || !Object.hasOwn(lock.packages,'')) fail('LOCK_PACKAGES_INVALID')
    }},
    {name:'package-versions', after:['node','lockfile'], async run() {
      for (const name of packages) {
        const key = 'node_modules/' + name
        let installed
        try { installed = JSON.parse(await readFile('/suite/' + key + '/package.json')) }
        catch { fail('PACKAGE_MANIFEST_UNREADABLE') }
        if (!lock.packages[key]?.version || installed.version !== lock.packages[key].version) fail('PACKAGE_VERSION_MISMATCH')
      }
    }},
    {name:'npm-graph', after:['node','lockfile'], async run() {
      const npm = await findNpm()
      const config = await mkdtemp('/tmp/td2-npm-config-')
      try {
        for (const name of ['user','global']) await writeFile(config + '/' + name + '.npmrc', '', {flag:'wx',mode:0o600})
        try {
          execFileSync(npm, ['ls', '--all', '--offline', '--json'], {
            cwd: '/suite', env: {PATH: process.env.PATH, HOME: '/tmp', npm_config_cache: '/tmp/td2-npm-cache',
              npm_config_userconfig: config + '/user.npmrc', npm_config_globalconfig: config + '/global.npmrc'},
            timeout:40_000, maxBuffer:32 * 1024 * 1024, stdio:['ignore','pipe','pipe']
          })
        } catch (error) {
          if (!matchesKnownChokidarReport(error)) fail(npmFailure(error))
          let matches
          try {
            const Arborist = createRequire(npm)('@npmcli/arborist')
            const tree = await new Arborist({path:'/suite', offline:true}).loadActual()
            matches = matchesKnownChokidarEdges(lock, tree.inventory.values())
          } catch { fail('NPM_DEBT_EVIDENCE_INCOMPLETE') }
          if (!matches) fail('NPM_DEBT_NOT_APPROVED')
          return knownDebt
        }
      } finally { await rm(config, {recursive:true,force:true}) }
    }},
    {name:'sharp', after:['package-versions'], run: () => nativeCheck('sharp', sharp =>
      sharp({create:{width:1,height:1,channels:3,background:'#000'}}).png().toBuffer())},
    {name:'esbuild', after:['package-versions'], run: () => nativeCheck('esbuild', esbuild =>
      esbuild.transformSync('const a: number = 1', {loader:'ts'}))},
    {name:'rollup', after:['package-versions'], run: () => nativeCheck('rollup', async rollup => {
      const bundle = await rollup.rollup({input:'entry', plugins:[{
        name:'synthetic', resolveId: id => id, load: () => 'export default 1'
      }]})
      try { await bundle.generate({format:'es'}) } finally { await bundle.close() }
    })},
    {name:'lightningcss', after:['package-versions'], run: () => nativeCheck('lightningcss', css =>
      css.transform({filename:'test.css', code:Buffer.from('a { color: red }')}))},
    {name:'chromium', after:['package-versions'], async run() {
      let chromium
      try { ({chromium} = requireSuite('playwright')) } catch { fail('PLAYWRIGHT_LOAD_FAILED') }
      try { await access(chromium.executablePath()) } catch { fail('CHROMIUM_EXECUTABLE_MISSING') }
      let browser
      try { browser = await chromium.launch({timeout:15_000}) } catch (error) {
        const detail = String(error.message)
        if (/missing dependencies|error while loading shared libraries|host system is missing/i.test(detail)) fail('CHROMIUM_SYSTEM_LIBRARIES_MISSING')
        if (/no usable sandbox|sandboxing failed|running as root without/i.test(detail)) fail('CHROMIUM_SANDBOX_FAILED')
        if (error.name === 'TimeoutError') fail('CHROMIUM_LAUNCH_TIMEOUT')
        fail('CHROMIUM_LAUNCH_FAILED')
      }
      try {
        const page = await browser.newPage()
        await page.setContent('<title>TD-2 local</title>', {timeout:5000})
        if (await page.title() !== 'TD-2 local') fail('CHROMIUM_PAGE_FAILED')
      } catch { fail('CHROMIUM_PAGE_FAILED') }
      finally { await browser.close() }
    }}
  ]
}

export async function runChecks(specs, output) {
  const passed = new Map()
  for (const {name, run, after = []} of specs) {
    try {
      if (after.some(dependency => !passed.get(dependency))) fail('PREREQUISITE_FAILED')
      const result = await run()
      passed.set(name,true)
      output(result === knownDebt ? 'PASS WITH KNOWN DEBT ' + name : 'PASS ' + name)
    } catch (error) {
      passed.set(name,false)
      output('FAIL ' + name + ' ' + (error instanceof CheckFailure ? error.message : 'UNEXPECTED_PROBE_ERROR'))
    }
  }
  return [...passed.values()].every(Boolean)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runChecks(checks(process.argv[2]), console.log)
  console.log(result ? 'PASS' : 'LINUX_RUNNER_NOT_QUALIFIED')
  if (!result) process.exitCode = 1
}
