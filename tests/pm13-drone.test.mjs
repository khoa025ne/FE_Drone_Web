import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

const { code } = await transform(await readFile(new URL('../src/pages/(pm)/drone-review/missionOperations.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' })
const { canDecideMissionCandidate, candidatePoint, clipForCandidate, currentMissionClip, groupMissionLegs, isSourceNotReady, missionIntervals, missionOfferLegs, missionDueRefreshDelay, operationalReviewMissionId, parseMissionVerificationSource, confirmedMissionVerificationTarget } =
  await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

const candidate = {
  canDecide: true, sourceStatus: 'READY', version: 'AAAAAAAAAAE=', point: null,
  trace: { clipId: 'current', legId: 'leg', sourceVideoFileId: 'file', clipGeneration: 2 },
}
const current = { clipId: 'current', legId: 'leg', videoFileId: 'file', generation: 2 }

test('legacy survey links with projectId and legacy dataset links still open the existing review', () => {
  const project = new URLSearchParams('projectId=project')
  assert.equal(operationalReviewMissionId('/pm/surveys/task/review', 'task', project), null)
  assert.equal(operationalReviewMissionId('/pm/drone-mission/mission', 'mission', project), 'mission')
  assert.equal(operationalReviewMissionId('/pm/drone-mission/mission', 'mission', new URLSearchParams('projectId=project&dataset=dataset')), null)
  assert.equal(operationalReviewMissionId('/sup/drone-mission/mission', 'mission', project), null)
  assert.equal(operationalReviewMissionId('/pm/drone-mission', undefined, new URLSearchParams('projectId=project&missionId=mission')), 'mission')
})

test('W33 groups 4 km into two intervals and three independent leg IDs', () => {
  const groups = groupMissionLegs([
    { legId: 'center', fromM: 3000, toM: 4000, stripId: 'CENTER' },
    { legId: 'right', fromM: 0, toM: 3000, stripId: 'RIGHT_LANE' },
    { legId: 'left', fromM: 0, toM: 3000, stripId: 'LEFT_LANE' },
  ])
  assert.deepEqual(groups.map(group => group.map(leg => leg.legId)), [['left', 'right'], ['center']])
})

test('W32 uses continuous published chainage and a separate stable leg for each requested position', () => {
  const intervals = missionIntervals([{ fromM: 0, toM: 2600 }, { fromM: 2600, toM: 4000 }])
  assert.deepEqual(intervals, [{ fromM: 0, toM: 3000 }, { fromM: 3000, toM: 4000 }])
  const ids = ['leg-left', 'leg-right', 'leg-center']
  const legs = missionOfferLegs(intervals, [['RIGHT_LANE', 'LEFT_LANE'], ['CENTER']], () => ids.shift())
  assert.deepEqual(legs, [
    { legId: 'leg-left', fromM: 0, toM: 3000, stripId: 'LEFT_LANE' },
    { legId: 'leg-right', fromM: 0, toM: 3000, stripId: 'RIGHT_LANE' },
    { legId: 'leg-center', fromM: 3000, toM: 4000, stripId: 'CENTER' },
  ])
  assert.deepEqual(missionIntervals([{ fromM: 0, toM: 2500 }, { fromM: 2600, toM: 4000 }]), [])
  assert.throws(() => missionOfferLegs(intervals, [[], ['CENTER']], () => 'id'), /vị trí/)
  assert.throws(() => missionOfferLegs(intervals, [['A'], ['CENTER']], () => 'id'), /vị trí/)
})

test('W32 Case handoff preserves the exact Report and point and requires a verified route', () => {
  const id = n => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const target = { caseId: id(1), reportId: id(2), pointId: id(3) }
  const source = { routeId: id(4), ...target }
  assert.deepEqual(parseMissionVerificationSource(new URLSearchParams(source)), source)
  assert.equal(parseMissionVerificationSource(new URLSearchParams()), undefined)
  assert.equal(parseMissionVerificationSource(new URLSearchParams({ caseId: target.caseId })), null)
  const verification = { caseId: target.caseId, routeId: source.routeId, reports: [
    { reportId: id(5), points: [{ pointId: id(6), ready: false }] },
    { reportId: target.reportId, points: [{ pointId: target.pointId, ready: false }] },
  ] }
  assert.deepEqual(confirmedMissionVerificationTarget(source, verification), target)
  assert.equal(confirmedMissionVerificationTarget({ ...source, pointId: id(6) }, verification), undefined)
  assert.equal(confirmedMissionVerificationTarget({ ...source, routeId: id(7) }, verification), undefined)
  assert.equal(confirmedMissionVerificationTarget(source, { ...verification, routeId: null }), undefined)
  const inbox = { ...target, routeId: null, candidateRouteIds: [source.routeId], isHistorical: false, ready: false }
  assert.deepEqual(confirmedMissionVerificationTarget(source, { ...verification, routeId: null }, inbox), target)
  assert.equal(confirmedMissionVerificationTarget(source, { ...verification, routeId: null }, { ...inbox, isHistorical: true }), undefined)
  assert.equal(confirmedMissionVerificationTarget(source, { ...verification, routeId: null }, { ...inbox, reportId: id(5) }), undefined)
})

test('W13 requires READY, current evidence and a valid version; null point stays null', () => {
  assert.equal(candidatePoint(candidate), null)
  assert.equal(clipForCandidate(candidate, [current]), current)
  assert.equal(canDecideMissionCandidate(candidate, [current]), true)
  for (const overrides of [{ canDecide: false }, { sourceStatus: 'HISTORICAL' }, { version: 'W/"AAAAAAAAAAE="' }]) {
    assert.equal(canDecideMissionCandidate({ ...candidate, ...overrides }, [current]), false)
  }
  assert.equal(canDecideMissionCandidate(candidate, [{ ...current, generation: 3 }]), false)
  assert.equal(clipForCandidate(candidate, [{ ...current, clipId: 'replacement' }]), undefined)
  assert.equal(currentMissionClip([{ ...current, state: 'REPLACED' }], 'leg'), undefined)
  assert.equal(currentMissionClip([current, { ...current, clipId: 'replacement' }], 'leg'), undefined)
})

test('Only the documented 409 clears candidate source selection', () => {
  assert.equal(isSourceNotReady({ response: { status: 409, data: { code: 'source_not_ready' } } }), true)
  assert.equal(isSourceNotReady({ response: { status: 409, data: { code: 'source_conflict' } } }), false)
  assert.equal(isSourceNotReady({ response: { status: 403, data: { code: 'source_not_ready' } } }), false)
})

test('the next BE read follows the earliest pending due time without deriving isLate locally', () => {
  const now = Date.parse('2026-12-17T00:00:00Z')
  const upcoming = { dueAt: '2026-12-17T07:01:00+07:00', isLate: false }
  assert.equal(missionDueRefreshDelay([upcoming, { ...upcoming, dueAt: '2026-12-17T07:02:00+07:00' }], now), 60_100)
  assert.equal(missionDueRefreshDelay([{ ...upcoming, firstSubmittedAt: '2026-12-17T00:00:00Z' },
    { ...upcoming, isLate: true }, { ...upcoming, dueAt: '2026-12-16T23:59:00Z' }], now), false)
})
