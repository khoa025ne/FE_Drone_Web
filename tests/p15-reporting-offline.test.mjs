import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

async function loadAllowlist() {
  const src = await readFile(new URL('../src/api/services/collectionQueryAllowlist.ts', import.meta.url), 'utf8')
  const { code } = await transform(src, { loader: 'ts', format: 'esm' })
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`)
}

test('P15 R03: collection query allowlists strip forbidden keys (status, sort on ai-mock-runs, search/source on exports)', async () => {
  const mod = await loadAllowlist()
  const offline = mod.buildOfflinePackagesQuery({ limit: 20, cursor: 'c1', search: 'b1', sort: 'newest', ...({ status: 'OPEN', packageCode: 'PK123' }) })
  assert.deepEqual(offline, { limit: 20, cursor: 'c1', search: 'b1', sort: 'newest' })

  const retention = mod.buildRetentionEvaluationsQuery({ limit: 10, search: 'hold', sort: 'oldest', ...({ status: 'ACTIVE' }) })
  assert.deepEqual(retention, { limit: 10, search: 'hold', sort: 'oldest' })

  const mockRuns = mod.buildAiMockRunsQuery({ limit: 15, datasetId: 'ds-1', surveyTaskId: 'st-1', ...({ sort: 'newest', status: 'DONE' }) })
  assert.deepEqual(mockRuns, { limit: 15, datasetId: 'ds-1', surveyTaskId: 'st-1' })

  const exportsQ = mod.buildExportsQuery({ limit: 25, cursor: 'e1', sort: 'newest', ...({ search: 'x', source: 'y', status: 'READY' }) })
  assert.deepEqual(exportsQ, { limit: 25, cursor: 'e1', sort: 'newest' })
})

test('P15: SUP /sup/reports -> RiskAnalytics and /sup/risk-analytics -> ReportingMenu asymmetry preserved', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const supSection = appSrc.slice(appSrc.indexOf('path="/sup"'))
  assert.match(supSection, /<Route path="reports" element=\{<RiskAnalytics \/>\}/)
  assert.match(supSection, /<Route path="risk-analytics" element=\{<ReportingMenu \/>\}/)
})
