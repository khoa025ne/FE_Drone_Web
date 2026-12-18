import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

async function loadRouteHelpers() {
  const src = await readFile(new URL('../src/api/services/operationalRouteService.ts', import.meta.url), 'utf8')
  const patched = src
    .replace(/import\s+\{\s*useAuthStore\s*\}\s+from\s+['"][^'"]+['"]\r?\n/, 'const useAuthStore = { getState: () => globalThis.__testAuth }\n')
    .replace(/import\s+\{\s*RoleCode\s*\}\s+from\s+['"][^'"]+['"]\r?\n/, 'const RoleCode = { PROJECT_MANAGER: "PROJECT_MANAGER", SUPERVISOR: "SUPERVISOR" }\n')
    .replace(/import\s+\{\s*apiClient\s*\}\s+from\s+['"][^'"]+['"]\r?\n/, 'const apiClient = { get: (...a: any[]) => globalThis.__testGet(...a) }\n')
  const { code } = await transform(patched, { loader: 'ts', format: 'esm' })
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`)
}

const VALID_UUID = '11111111-1111-4111-8111-111111111111'
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222'
const VALID_UUID_3 = '33333333-3333-4333-8333-333333333333'

test('P04 C01/C02: listRouteCandidates enforces PM-only role, UUID cursor, limit 1..100, and warning fallback', async () => {
  const mod = await loadRouteHelpers()

  globalThis.__testAuth = { isAuthenticated: true, authEpoch: 1, user: { id: 'u1', role: 'SUPERVISOR' } }
  await assert.rejects(() => mod.listRouteCandidates(VALID_UUID), /Chỉ huy trưởng/)

  let captured = null
  globalThis.__testAuth = { isAuthenticated: true, authEpoch: 2, user: { id: 'u2', role: 'PROJECT_MANAGER' } }
  globalThis.__testGet = async (url, cfg) => {
    captured = { url, params: cfg.params }
    return {
      data: {
        items: [{
          roadSectionId: VALID_UUID,
          roadSectionVersionId: VALID_UUID_2,
          segmentSetId: VALID_UUID_3,
          widthProfile: [{ fromM: 0, toM: 500, widthM: 7.5 }],
          warnings: ['route_source_warranty_missing', 'future_unknown_warning'],
          routeIds: [],
        }],
        nextCursor: VALID_UUID_2,
      },
    }
  }
  const page = await mod.listRouteCandidates(VALID_UUID, { limit: 50, cursor: VALID_UUID_3 })
  assert.equal(captured.url, `/projects/${VALID_UUID}/route-candidates`)
  assert.deepEqual(captured.params, { limit: 50, cursor: VALID_UUID_3 })
  assert.equal(page.nextCursor, VALID_UUID_2)
  assert.equal(mod.formatRouteCandidateWarning('route_source_not_published'), 'Phân đoạn chưa công bố (PUBLISHED)')
  assert.equal(mod.formatRouteCandidateWarning('future_unknown_warning'), 'future_unknown_warning')

  await assert.rejects(() => mod.listRouteCandidates(VALID_UUID, { cursor: 'not-a-uuid' }), /UUID/)
  await assert.rejects(() => mod.listRouteCandidates(VALID_UUID, { limit: 101 }), /1\.\.100/)
})

test('P04 C01: isRouteCandidateCreatable blocks missing version/segmentSet or blocking warnings', async () => {
  const { isRouteCandidateCreatable } = await loadRouteHelpers()
  assert.equal(isRouteCandidateCreatable({
    roadSectionId: VALID_UUID,
    roadSectionVersionId: VALID_UUID_2,
    segmentSetId: VALID_UUID_3,
    widthProfile: [{ fromM: 0, toM: 100, widthM: 7 }],
    warnings: ['route_source_warranty_missing'],
    routeIds: [],
  }), true)

  assert.equal(isRouteCandidateCreatable({
    roadSectionId: VALID_UUID,
    roadSectionVersionId: null,
    segmentSetId: VALID_UUID_3,
    widthProfile: [{ fromM: 0, toM: 100, widthM: 7 }],
    warnings: [],
    routeIds: [],
  }), false)

  assert.equal(isRouteCandidateCreatable({
    roadSectionId: VALID_UUID,
    roadSectionVersionId: VALID_UUID_2,
    segmentSetId: VALID_UUID_3,
    widthProfile: [{ fromM: 0, toM: 100, widthM: 7 }],
    warnings: ['route_source_not_published'],
    routeIds: [],
  }), false)
})
