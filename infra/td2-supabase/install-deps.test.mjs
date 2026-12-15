import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

test('npm installation uses two separately created empty configs and drops inherited environment', () => {
  const script = readFileSync(new URL('./install-deps.sh', import.meta.url), 'utf8')
  const user = /--userconfig="\$config_dir\/([^"]+)"/.exec(script)?.[1]
  const global = /--globalconfig="\$config_dir\/([^"]+)"/.exec(script)?.[1]
  assert.ok(user && global)
  assert.notEqual(user, global)
  for (const file of [user, global]) assert.ok(script.includes(': > "$config_dir/' + file + '"'))
  assert.match(script, /env -i .*HOME=/)
})
