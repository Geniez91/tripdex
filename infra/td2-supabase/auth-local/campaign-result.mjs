export function completeCampaign(exitCode,report,labels,clean,retired) {
  if (exitCode!==0 || !clean || !retired || report?.phase!=='COMPLETE'
      || report.failure!==null || report.cleanupFailure!==null
      || !Array.isArray(report.results) || report.results.length!==labels.size) return false
  return new Set(report.results.map(result=>result.scenario)).size===labels.size
    && report.results.every(result=>labels.has(result.scenario) && result.status==='PASS')
}
