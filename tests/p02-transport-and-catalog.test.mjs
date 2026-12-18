import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

async function importTs(relPath) {
  const src = await readFile(new URL(relPath, import.meta.url), 'utf8')
  const { code } = await transform(src, { loader: 'ts', format: 'esm' })
  return import(`data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`)
}

test('P02: verifiedStrongVersionEtag accepts strong ETag and rejects weak ETag W/"..."', async () => {
  const { verifiedStrongVersionEtag } = await importTs('../src/api/versionEtag.ts')
  assert.equal(verifiedStrongVersionEtag('"v42"', 'v42'), '"v42"')
  assert.equal(verifiedStrongVersionEtag('W/"v42"', 'v42'), null, 'Weak ETag must be rejected')
  assert.equal(verifiedStrongVersionEtag('"v41"', 'v42'), null, 'Mismatched ETag must be rejected')
  assert.equal(verifiedStrongVersionEtag(undefined, 'v42'), null)
  assert.equal(verifiedStrongVersionEtag('"v42"', ''), null)
})

test('P02: displayCodes helper formats 5-char codes safely and never fabricates from UUID', async () => {
  const mod = await importTs('../src/utils/displayCodes.ts')
  assert.equal(mod.formatDisplayCode('TK9A2'), 'TK9A2')
  assert.equal(mod.formatDisplayCode('  DF1B3  '), 'DF1B3')
  assert.equal(mod.formatDisplayCode(null), 'Chưa có mã')
  assert.equal(mod.formatDisplayCode(undefined), 'Chưa có mã')
  assert.equal(mod.formatDisplayCode(''), 'Chưa có mã')
  assert.equal(mod.formatDisplayCode('550e8400-e29b-41d4-a716-446655440000'), 'Chưa có mã', 'Must not display raw UUID as 5-char code')
  assert.equal(mod.isAssignableDefectTypeCode('POTHOLE'), true)
  assert.equal(mod.isAssignableDefectTypeCode('REPAIR_PATCH'), false)
  assert.equal(mod.isAssignableDefectTypeCode('repair_patch'), false)
})

test('P02: extractProblemDetails preserves status, code, correlationId and separates 401 vs 403', async () => {
  const { extractProblemDetails } = await importTs('../src/utils/displayCodes.ts')
  const p403 = extractProblemDetails({ response: { status: 403, data: { code: 'access_forbidden', title: 'Forbidden', correlationId: 'corr-123' } } })
  assert.equal(p403.status, 403)
  assert.equal(p403.code, 'access_forbidden')
  assert.equal(p403.correlationId, 'corr-123')
  assert.equal(p403.requiresReauth, false)

  const p401 = extractProblemDetails({ response: { status: 401, data: { code: 'unauthorized' } } })
  assert.equal(p401.status, 401)
  assert.equal(p401.requiresReauth, true)
})

test('P02: handoverUploadService signed PUT omits credentials/Authorization/CSRF and verifies after complete', async () => {
  const src = await readFile(new URL('../src/api/services/handoverUploadService.ts', import.meta.url), 'utf8')
  assert.match(src, /method:\s*'PUT',\s*credentials:\s*'omit'/)
  assert.doesNotMatch(src, /fetch\(url,[\s\S]{0,160}(Authorization|X-CSRF-TOKEN)/)
  assert.match(src, /\/complete/)
  assert.match(src, /VERIFIED/)
})

test('P02: DefectTypeAdminPanel and defectTypeAdminService are read-only (no POST/PUT to defect-types/admin)', async () => {
  const panelSrc = await readFile(new URL('../src/pages/(sup)/system-control/DefectTypeAdminPanel.tsx', import.meta.url), 'utf8')
  const svcSrc = await readFile(new URL('../src/api/services/defectTypeAdminService.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(panelSrc, /defectTypeAdminService\.create/)
  assert.doesNotMatch(panelSrc, /defectTypeAdminService\.update/)
  assert.doesNotMatch(panelSrc, /Thêm loại hư hỏng/)
  assert.doesNotMatch(svcSrc, /apiClient\.post<[^>]*>\(['"]\/catalog\/defect-types\/admin/)
  assert.doesNotMatch(svcSrc, /apiClient\.put<[^>]*>\([`'"]\/catalog\/defect-types\/admin/)
})
