const bindings = {
  gateway: {'/etc/nginx/conf.d/default.conf':'gateway.conf'},
  runner: {'/probe.mjs':'probe.mjs','/runner-check.mjs':'runner-check.mjs'}
}

function requireState(ok, code) {
  if (!ok) throw Error(code)
}

function asEnv(entries) {
  const values = new Map()
  requireState(Array.isArray(entries), 'UNSAFE_RUNTIME_ENV')
  for (const entry of entries) {
    const index = typeof entry === 'string' ? entry.indexOf('=') : -1
    requireState(index > 0 && !values.has(entry.slice(0,index)), 'UNSAFE_RUNTIME_ENV')
    values.set(entry.slice(0,index),entry.slice(index+1))
  }
  return values
}

export function checkRuntimeConfig(actual, service, image) {
  const expected = asEnv(image.Env ?? [])
  for (const [key,value] of Object.entries(service.environment ?? {})) {
    requireState(typeof value === 'string', 'UNSAFE_RUNTIME_ENV')
    expected.set(key,value)
  }
  const received = asEnv(actual.Env)
  requireState(expected.size === received.size
    && [...expected].every(([key,value]) => received.get(key) === value), 'RUNTIME_ENV_MISMATCH')
  const same = (left,right) => JSON.stringify(left ?? []) === JSON.stringify(right ?? [])
  requireState(same(actual.Cmd,service.command ?? image.Cmd)
    && same(actual.Entrypoint,service.entrypoint ?? image.Entrypoint)
    && (actual.WorkingDir ?? '') === (service.working_dir ?? image.WorkingDir ?? '')
    && (actual.User ?? '') === (service.user ?? image.User ?? ''), 'RUNTIME_PROCESS_CONFIG_MISMATCH')
}

function windowsBind(path) {
  if (typeof path !== 'string') return undefined
  const p = path.replaceAll('\\','/')
  const match = /^(?:([A-Za-z]):|\/(?:run\/desktop\/mnt\/host|host_mnt)\/([A-Za-z]))\/(.+)$/.exec(p)
  if (!match || match[3].split('/').some(part => !part || part === '.' || part === '..')) return undefined
  return ((match[1] ?? match[2]) + ':/' + match[3]).toLowerCase()
}

export function checkRuntimeMounts(mounts, service, config, projectRoot, project, inspectVolume) {
  const expected = config.services[service].volumes ?? []
  const knownBinds = bindings[service] ?? {}
  requireState(Array.isArray(mounts) && Array.isArray(expected)
    && mounts.length === expected.length
    && new Set(mounts.map(mount => mount.Destination)).size === mounts.length, 'UNSAFE_MOUNT')
  const files = []
  for (const entry of expected) {
    const mount = mounts.find(item => item.Destination === entry.target)
    requireState(mount?.Type === entry.type && mount.RW === !entry.read_only, 'UNSAFE_MOUNT')
    if (entry.type === 'bind') {
      const file = knownBinds[entry.target]
      const source = file && windowsBind(projectRoot + file)
      requireState(source && source === windowsBind(entry.source)
        && source === windowsBind(mount.Source) && entry.read_only === true, 'UNAPPROVED_BIND_SOURCE')
      files.push({file,target:entry.target})
    } else {
      const name = project + '_' + entry.source
      requireState(entry.type === 'volume' && config.volumes?.[entry.source]?.name === name
        && mount.Name === name, 'UNAPPROVED_VOLUME')
      const volume = inspectVolume(name)
      const labels = volume.Labels
      requireState(volume.Name === name && volume.Driver === 'local'
        && Object.keys(volume.Options ?? {}).length === 0 && mount.Driver === 'local'
        && typeof volume.Mountpoint === 'string' && mount.Source === volume.Mountpoint
        && (entry.source === 'runner-suite'
          ? labels?.['io.tripdex.td2.runner'] === 'linux-amd64'
          : labels?.['com.docker.compose.project'] === project
            && labels?.['com.docker.compose.volume'] === entry.source), 'UNAPPROVED_VOLUME')
    }
  }
  requireState(files.length === Object.keys(knownBinds).length, 'INCOMPLETE_BIND_SET')
  return files
}

export function checkMountedHashes(files, hashes, readDigest) {
  for (const {file,target} of files) {
    const approved = hashes[file]
    requireState(typeof approved === 'string' && /^[a-f0-9]{64}$/.test(approved)
      && readDigest(target) === approved, 'RUNTIME_FILE_HASH_MISMATCH')
  }
}
