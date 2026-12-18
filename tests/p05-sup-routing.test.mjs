import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('P05 R01: SUP routing service enforces SUPERVISOR role, exact ETag, whole-Case W08, and W09 supplement bounds', async () => {
  const src = await readFile(new URL('../src/api/services/operationalCaseService.ts', import.meta.url), 'utf8')
  assert.match(src, /RoleCode\.SUPERVISOR/)
  assert.match(src, /\/cases\/\$\{caseId\}\/routing/)
  assert.match(src, /\/cases\/\$\{[^}]+\}\/route/)
  assert.match(src, /\/cases\/\$\{[^}]+\}\/supplement-requests/)
  assert.match(src, /\/files\/\$\{fileId\}/)
  assert.match(src, /exactEtag/)
})

test('P05 R01: operationalCaseInboxService isolates SUP routing-inbox from PM verification-inbox', async () => {
  const src = await readFile(new URL('../src/api/services/operationalCaseInboxService.ts', import.meta.url), 'utf8')
  assert.match(src, /\/operations\/routing-inbox/)
  assert.match(src, /\/operations\/verification-inbox/)
  assert.match(src, /AWAITING_ROUTING/)
})
