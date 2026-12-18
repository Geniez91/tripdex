import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { docker, run } from './local-target.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const paths = ['package.json','package-lock.json','apps/api','apps/web','data/city-map-tiers.json']

function sourceArchive(runCommand) {
  const revision = runCommand('git',['rev-parse','--verify','HEAD'],{cwd:root}).toString().trim()
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('SOURCE_REVISION_UNAVAILABLE')
  runCommand('git',['diff','--quiet',revision,'--',...paths],{cwd:root})
  const tracked = runCommand('git',['ls-tree','-r',revision,'--',...paths],{cwd:root}).toString()
  if (tracked.split('\n').some(line => /^(120000|160000) /.test(line))) throw Error()
  const archive = runCommand('git',['archive','--format=tar',revision,'--',...paths],{cwd:root,maxBuffer:160*1024*1024})
  return {archive,revision}
}

export function stageSources(runner,scratch,{runCommand=run,dockerCommand=docker}={}) {
  const {archive,revision} = sourceArchive(runCommand)
  dockerCommand(['exec','-i',runner,'sh','-ec',`
    umask 022
    mkdir "$1"
    tar -xf - -C "$1" --exclude="*/.env*" --exclude="*/.npmrc" --exclude="*/node_modules"
    test ! -e "$1/apps/api/dist"
    test ! -e "$1/apps/web/.output"
    test ! -e "$1/apps/web/.nuxt"
    ln -s /suite/node_modules "$1/node_modules"
    if [ -d /suite/apps/api/node_modules ]; then
      ln -s /suite/apps/api/node_modules "$1/apps/api/node_modules"
    fi
    # Nuxt must be able to create node_modules/.cache inside the staged workspace.
    mkdir "$1/apps/web/node_modules" "$1/auth-local"
    for entry in /suite/apps/web/node_modules/* /suite/apps/web/node_modules/.[!.]* /suite/apps/web/node_modules/..?*; do
      case "$entry" in */.cache) continue;; esac
      if [ -e "$entry" ] || [ -L "$entry" ]; then ln -s "$entry" "$1/apps/web/node_modules/"; fi
    done
  `,'td2',scratch],{input:archive})
  return revision
}

export function stageRunnerFile(runner,scratch,file) {
  docker(['exec','-i',runner,'sh','-ec','umask 022; cat > "$1"; chmod 644 "$1"','td2',scratch+'/auth-local/'+file],
    {input:readFileSync(new URL(file,import.meta.url))})
}

export function stageBrowserPackages(runner,scratch) {
  docker(['exec','-w',scratch+'/auth-local',runner,'sh','-ec',`
    umask 022
    mkdir -p node_modules/@playwright
    for package in @playwright/test playwright playwright-core; do
      if [ ! -d "node_modules/$package" ]; then
        cp -R "/suite/node_modules/$package" "node_modules/$package"
      fi
      chmod -R go+rX "node_modules/$package"
    done
  `])
}
