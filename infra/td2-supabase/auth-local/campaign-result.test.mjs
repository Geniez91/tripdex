import assert from 'node:assert/strict'
import { test } from 'node:test'
import { completeCampaign } from './campaign-result.mjs'

const labels = new Set(['A','B'])
const cleanReport = {phase:'COMPLETE',failure:null,cleanupFailure:null,results:[
  {scenario:'A',status:'PASS'},{scenario:'B',status:'PASS'}
]}

test('accepts a process with exit 0 and a conforming complete report', () => {
  assert.equal(completeCampaign(0,cleanReport,labels,true,true),true)
})

test('rejects a valid success report when the process failed or was interrupted', () => {
  for (const exit of [1,2,null,undefined]) assert.equal(completeCampaign(exit,cleanReport,labels,true,true),false)
})

test('rejects a duplicate, a missing result and a cleanup failure', () => {
  for (const partial of [
    {...cleanReport,results:[cleanReport.results[0],cleanReport.results[0]]},
    {...cleanReport,results:cleanReport.results.slice(0,1)},
    {...cleanReport,cleanupFailure:'CLEANUP_OPERATION_FAILED'}
  ]) assert.equal(completeCampaign(0,partial,labels,true,true),false)
})
