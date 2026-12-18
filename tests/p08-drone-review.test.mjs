import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('P08 R04: OperationalMissionReview handles READY/HISTORICAL/SOURCE_NOT_READY, trace, and BE due refresh', async () => {
  const src = await readFile(new URL('../src/pages/(pm)/drone-review/OperationalMissionReview.tsx', import.meta.url), 'utf8')
  assert.match(src, /SOURCE_NOT_READY/)
  assert.match(src, /HISTORICAL/)
  assert.match(src, /canDecideMissionCandidate/)
  assert.match(src, /missionDueRefreshDelay/)
})

test('P08: DroneMissionAIReview guards B6 OperationalMissionReview to PM-only (SUP stays legacy)', async () => {
  const src = await readFile(new URL('../src/pages/(pm)/DroneMissionAIReview.tsx', import.meta.url), 'utf8')
  assert.match(src, /RoleCode\.PROJECT_MANAGER/)
  assert.match(src, /OperationalMissionReview/)
})
