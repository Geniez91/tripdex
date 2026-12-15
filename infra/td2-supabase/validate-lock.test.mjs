import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateLock } from './validate-lock.mjs'

test('accepts npm root empty key, local workspace links and registry packages', () => {
  assert.doesNotThrow(() => validateLock(JSON.stringify({packages:{
    '': {workspaces:['apps/*']},
    'node_modules/api': {resolved:'apps/api',link:true},
    'node_modules/example': {resolved:'https://registry.npmjs.org/example/-/example.tgz'}
  }})))
})

test('rejects a foreign package source with the root empty key present', () => {
  assert.throws(() => validateLock(JSON.stringify({packages:{
    '': {}, 'node_modules/example': {resolved:'https://other.invalid/example.tgz'}
  }})), /UNAPPROVED_LOCK_SOURCE/)
})
