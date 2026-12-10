import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'
async function load(path, deps = {}) {
  const src = await readFile(new URL('../' + path, import.meta.url), 'utf8')
  const { code } = await transform(src.replace(/^import .*$/gm, ''), { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  new Function('module', ...Object.keys(deps), code)(module, ...Object.values(deps))
  return module.exports
}
const presentation = await load('src/pages/(pm)/fast-track/defectPresentation.ts', { severityLabel: () => '', taskAssigneeDisplayName: () => '' })
test('eligibility reasons are distinct readable lines and synonymous trial reasons collapse', () => {
  const notice = presentation.defectNotice('COVERAGE_MAPPING_UNKNOWN; SOURCE_STALE; TEST_ONLY_MAPPING; TEST_ONLY_SOURCE_NOT_EXECUTABLE; FIRST_START_NOT_VERIFIED; EXECUTION_WINDOW_EXPIRED')
  assert.equal(notice.split('\n').length, 5)
  assert.match(notice, /Chưa có xác nhận độ phủ phù hợp/)
  assert.match(notice, /Hồ sơ nguồn đã thay đổi/)
  assert.doesNotMatch(notice, /Chưa đủ thông tin/)
})
const coverage = await load('src/pages/(pm)/fast-track/coverageForm.ts')
const scope = { obligationId: 'new', roadSectionId: 'road', locationVersion: 'v', from: 10, to: 20, offsetFrom: 2, offsetTo: 3 }
const mapping = { id: 'old', scopeObligationId: 'other', roadSectionId: 'road', locationVersion: 'v', from: 9, to: 21, offsetFrom: 1, offsetTo: 4, applicableFromUtc: '2026-01-01T00:00:00Z', applicableToUtc: '2027-01-01T00:00:00Z' }
const form = { scopeId: 'new', from: '2026-12-10', through: '2026-12-11' }
test('coverage warns about simultaneous coverage across obligations without offering cross-obligation replacement', () => {
  assert.deepEqual(coverage.coverageConflicts({ scopes: [scope], history: [mapping] }, form).map(h => h.id), ['old'])
  assert.equal(coverage.coverageConflicts({ scopes: [scope], history: [{...mapping, locationVersion: 'other'}] }, form).length, 0)
  assert.equal(coverage.coverageConflicts({ scopes: [scope], history: [{...mapping, offsetTo: 2.5}] }, form).length, 0)
})
test('supersession removes old mapping even if successor only becomes effective in future', () => {
  const data = { scopes: [scope], history: [mapping, {...mapping, id: 'future', supersedesId: 'old', applicableFromUtc: '2027-02-01T00:00:00Z', applicableToUtc: '2027-03-01T00:00:00Z'}] }
  assert.equal(coverage.coverageConflicts(data, form).length, 0)
})

const dispatchUi = await readFile(new URL('../src/pages/(pm)/fast-track/FastTrackDispatchModal.tsx', import.meta.url), 'utf8')
const restoreExpression = dispatchUi.match(/const description=(.*?);setTask/)[1]
const codec = await load('src/utils/taskLocationInstructions.ts')
const restoreParsed = new Function('body', 'parseTaskLocation', `const { instructions, ...pins } = body.task; const parsed=parseTaskLocation(typeof instructions==='string' ? instructions : '', 'CONDITIONAL_FT'); return ${restoreExpression}`)
const restore = body => restoreParsed(body,codec.parseTaskLocation)
const scopePayload = await load('src/api/services/fastTrackMeasurementScope.ts')
test('new single instruction pending command restores text and keeps the original journal unchanged', () => {
  const text = 'X'.repeat(1000)
  const body = {reason: text, task: scopePayload.fastTrackMeasurementScope('', text)}
  const original = JSON.stringify(body)
  assert.equal(restore(body), text)
  assert.equal(body.task.instructions.length, 1000)
  assert.deepEqual(scopePayload.fastTrackMeasurementScope('', restore(body)), body.task)
  assert.equal(JSON.stringify(body), original)
})
test('legacy pending instructions still restore their separate scope without migrating payload', () => {
  const body = {reason: 'Chi dao', task: scopePayload.fastTrackMeasurementScope('Pham vi', 'Chi dao')}
  assert.equal(restore(body), 'Pham vi')
  assert.deepEqual(scopePayload.fastTrackMeasurementScope(restore(body), body.reason), body.task)
})
test('unified instructions enforce server limit and valid JSON scope without truncating', () => {
  assert.deepEqual(JSON.parse(scopePayload.fastTrackMeasurementScope('', 'Do thuc dia').measurementScope), {})
  assert.throws(() => scopePayload.fastTrackMeasurementScope('', 'X'.repeat(1001)), /1000/)
})

test('v1 repair pending restores human-only textarea without changing body or idempotency key',()=>{
 const location={kind:'repair',itemId:'11111111-1111-4111-8111-111111111111',routeVersionId:'22222222-2222-4222-8222-222222222222',segmentSetId:null,frame:'UNKNOWN',fromMeters:118,toMeters:232,fromOffset:null,toOffset:null,offsetFromMeters:1,offsetToMeters:5}
 const journal={key:'keep-key',body:{reason:'Dat bien bao',task:{instructions:codec.serializeTaskLocation(location,'Dat bien bao'),measurementScope:'{}'}}}
 const before=JSON.stringify(journal)
 assert.equal(restore(journal.body),'Dat bien bao')
 assert.equal(JSON.stringify(journal),before)
})
