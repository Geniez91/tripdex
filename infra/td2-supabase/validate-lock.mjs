import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function validateLock(source) {
  const {packages} = JSON.parse(source)
  if (!packages || !Object.hasOwn(packages, '')) throw Error('INVALID_LOCKFILE')
  for (const [name, entry] of Object.entries(packages)) {
    const {resolved} = entry
    if (resolved === undefined) continue
    if (entry.link === true && ['apps/api','apps/web'].includes(resolved)
        && /^node_modules\/[^/]+$/.test(name)) continue
    if (typeof resolved !== 'string' || !resolved.startsWith('https://registry.npmjs.org/')) {
      throw Error('UNAPPROVED_LOCK_SOURCE')
    }
    const url = new URL(resolved)
    if (url.origin !== 'https://registry.npmjs.org' || url.username || url.password) {
      throw Error('UNAPPROVED_LOCK_SOURCE')
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    validateLock(readFileSync(process.argv[2], 'utf8'))
    console.log('PASS')
  } catch {
    console.error('INVALID_OR_UNAPPROVED_LOCKFILE')
    process.exitCode = 1
  }
}
