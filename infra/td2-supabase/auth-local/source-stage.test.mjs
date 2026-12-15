import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stageSources } from './source-stage.mjs'

const sha = 'a'.repeat(40)
const archive = Buffer.from('archive fixture')
function fakeGit(calls) {
  return (program,args)=>{
    assert.equal(program,'git')
    calls.push(args)
    if (args[0]==='rev-parse') return Buffer.from(sha)
    if (args[0]==='archive') return archive
    return Buffer.alloc(0)
  }
}

test('stages only the pinned revision in a new directory without cached builds', () => {
  const calls = []
  const result = stageSources('runner','/tmp/td2-auth-new',{runCommand:fakeGit(calls),dockerCommand:(args,{input})=>{
    assert.equal(input,archive)
    assert.equal(args.at(-1),'/tmp/td2-auth-new')
    assert.match(args[5],/mkdir "\$1"/)
    for (const path of ['apps/api/dist','apps/web/.output','apps/web/.nuxt']) {
      assert.ok(args[5].includes('test ! -e "$1/'+path+'"'))
    }
  }})
  assert.equal(result,sha)
  assert.equal(calls.find(args=>args[0]==='archive')[2],sha)
  assert.equal(calls.find(args=>args[0]==='diff')[2],sha)
})

test('fails closed if a fresh runner directory cannot be created', () => {
  assert.throws(()=>stageSources('runner','/tmp/td2-auth-existing',{
    runCommand:fakeGit([]),dockerCommand:()=>{throw Error('DIR_EXISTS')}
  }),/DIR_EXISTS/)
})
