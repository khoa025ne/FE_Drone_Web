import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

async function loadService() {
  const src = await readFile(new URL('../src/api/services/defectRecordsService.ts', import.meta.url), 'utf8')
  const patched = src
    .replace(/import\s+\{\s*apiClient\s*\}\s+from\s+['"][^'"]+['"]\r?\n/, 'const apiClient = { get: (...a: any[]) => globalThis.__testGet(...a) }\n')
    .replace(/import\s+\{\s*useAuthStore\s*\}\s+from\s+['"][^'"]+['"]\r?\n/, 'const useAuthStore = { getState: () => globalThis.__testAuth }\n')
    .replace(/import\s+\{\s*RoleCode\s*\}\s+from\s+['"][^'"]+['"]\r?\n/, 'const RoleCode = { PROJECT_MANAGER: "PROJECT_MANAGER", SUPERVISOR: "SUPERVISOR" }\n')
  const { code } = await transform(patched, { loader: 'ts', format: 'esm' })
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`)
}

const PRJ = '11111111-1111-4111-8111-111111111111'
const ROUTE = '22222222-2222-4222-8222-222222222222'
const DEF = '33333333-3333-4333-8333-333333333333'

test('P13: buildOperationsDefectsParams enforces routeId for sort=fromM and builds role-safe deep links', async () => {
  const mod = await loadService()
  const withoutRoute = mod.buildOperationsDefectsParams({ search: 'DF123', status: 'VERIFIED', sort: 'fromM' })
  assert.equal('sort' in withoutRoute, false, 'sort=fromM requires routeId')

  const withRoute = mod.buildOperationsDefectsParams({ routeId: ROUTE, sort: 'fromM', limit: 25 })
  assert.equal(withRoute.routeId, ROUTE)
  assert.equal(withRoute.sort, 'fromM')

  assert.equal(mod.buildDefectRecordDeepLink('PROJECT_MANAGER', PRJ, DEF), `/pm/defect-records?projectId=${PRJ}&defectId=${DEF}`)
  assert.equal(mod.buildDefectRecordDeepLink('SUPERVISOR', PRJ, DEF), `/sup/defect-records?projectId=${PRJ}&defectId=${DEF}`)
})

test('P13: exactly 1 shared DefectRecordsPage component, 2 role routes, 0 standalone detail routes, read-only', async () => {
  const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const pageSrc = await readFile(new URL('../src/pages/(pm)/DefectRecordsPage.tsx', import.meta.url), 'utf8')
  const matches = appSrc.match(/path="defect-records"/g) ?? []
  assert.equal(matches.length, 2, 'Exactly 2 role routes (/pm/defect-records and /sup/defect-records)')
  assert.doesNotMatch(appSrc, /path="defect-records\/:id"/, 'No standalone detail route allowed')
  assert.doesNotMatch(pageSrc, /apiClient\.(post|put|patch|delete)/, 'DefectRecordsPage must be strictly read-only')
  assert.match(pageSrc, /role="dialog"/)
  assert.match(pageSrc, /Phản ánh liên quan/)
})
