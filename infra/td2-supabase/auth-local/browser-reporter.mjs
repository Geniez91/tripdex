const labels = new Set(['SESSION_SWITCH','LATE_SESSION_RESPONSE'])
export default class {
  onTestEnd(test,result) {
    if (labels.has(test.title)) console.log('TD2_BROWSER '+JSON.stringify({
      scenario:test.title,status:result.status === 'passed' ? 'PASS' : 'FAIL'
    }))
    if (result.status === 'timedOut') console.error('PLAYWRIGHT_TEST_TIMEOUT')
    else if (result.status === 'failed') console.error('PLAYWRIGHT_ASSERTION_FAILED')
  }
}
