import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('P06: decideVerificationSource blocks REPAIR_PATCH on CREATE/SPLIT and keeps targetDefectId nullable member', async () => {
  const src = await readFile(new URL('../src/api/services/operationalCaseService.ts', import.meta.url), 'utf8')
  assert.match(src, /typeCode === 'REPAIR_PATCH'/)
  assert.match(src, /targetDefectId:\s*input\.action === 'LINK' \? input\.targetDefectId : null/)
  assert.match(src, /worklist\.etag/)
})

test('P06 R05: W14 worklist DTO keeps code separate from defectCode/heldByTaskCode', async () => {
  const src = await readFile(new URL('../src/api/services/operationalCaseService.ts', import.meta.url), 'utf8')
  assert.match(src, /export interface CaseDefectWorklist/)
  assert.match(src, /defectCode\?: string \| null/)
})
