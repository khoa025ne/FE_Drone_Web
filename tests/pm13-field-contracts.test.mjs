import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

async function load(file, dependencies = {}) {
  const source = await readFile(new URL(file, import.meta.url), 'utf8')
  const { code } = await transform(source.trimStart().replace(/^import .*$/gm, ''), {
    loader: file.endsWith('.tsx') ? 'tsx' : 'ts', format: 'cjs',
  })
  const module = { exports: {} }
  new Function('module', ...Object.keys(dependencies), code)(module, ...Object.values(dependencies))
  return module.exports
}

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const expected = [{ caseId: id(1), reportId: id(2), pointId: id(4) }, { caseId: id(1), reportId: id(3), pointId: id(5) }]
const domainPath = '../src/api/services/pm13FieldDomain.ts'

test('B09 uses complete source identity and rejects duplicate points across source types', async () => {
  const { compareVerificationTargets: compare } = await load(domainPath)
  assert.deepEqual(compare(expected, [...expected].reverse()), [])
  assert.ok(compare(expected, [expected[0], { ...expected[1], reportId: id(9) }]).some(issue => issue.kind === 'unexpected'))
  assert.ok(compare(expected, [expected[0], { ...expected[1], pointId: id(9) }]).some(issue => issue.kind === 'missing'))
  assert.ok(compare(expected, [expected[0]]).some(issue => issue.kind === 'missing'))
  assert.ok(compare(expected, [...expected, { sourceResultId: id(6), pointId: id(4) }]).some(issue => issue.kind === 'duplicate'))
  assert.ok(compare(expected, [...expected, { sourceResultId: id(6), pointId: id(7) }]).some(issue => issue.kind === 'unexpected'))
  assert.ok(compare(expected, undefined).some(issue => issue.kind === 'invalid'))
})

test('W35 checks media scope and preserves original query bytes when requesting WebP', async () => {
  const { operationalEvidenceUrl, scopedEvidence } = await load(domainPath)
  const fileId = id(1), sourceId = id(2)
  const ref = { fileId, sourceId }
  assert.deepEqual(scopedEvidence([ref], [ref]), [ref])
  assert.deepEqual(scopedEvidence([ref], [{ fileId, sourceId: id(6) }]), [])
  assert.deepEqual(scopedEvidence([ref], undefined), [])
  assert.deepEqual(scopedEvidence([{ fileId }], [ref], false), [ref])
  assert.deepEqual(scopedEvidence([{ fileId }], [ref, { fileId, sourceId: id(6) }], false), [])
  const path = '/api/v1/projects/' + id(7) + '/evidence/' + fileId + '/content'
  const raw = path + '?proof=opaque%2Bbytes%2f&sourceId=' + sourceId
  const base = 'https://web.example/api/v1'
  assert.equal(operationalEvidenceUrl(raw, base, path, sourceId, false), 'https://web.example' + raw)
  assert.equal(operationalEvidenceUrl(raw, base, path, sourceId, true), 'https://web.example' + raw + '&thumbnail=true')
  assert.throws(() => operationalEvidenceUrl('https://other.example' + raw, base, path, sourceId, true))
  assert.throws(() => operationalEvidenceUrl(raw, base, path, id(4), true))
  assert.throws(() => operationalEvidenceUrl(raw + '&sourceId=' + sourceId, base, path, sourceId, true))
})

test('SUP can read accepted Fast Track only with explicit read-only capability', async () => {
  const { operationalResultVisible: visible } = await load(domainPath)
  const row = { kind: 'FAST_TRACK', state: 'ACCEPTED', canReview: false }
  assert.equal(visible('SUPERVISOR', row), true)
  assert.equal(visible('SUPERVISOR', { ...row, canReview: true }), false)
  assert.equal(visible('SUPERVISOR', { ...row, kind: 'MEASURE' }), false)
  assert.equal(visible('SUPERVISOR', { ...row, state: 'PENDING_PM' }), false)
  assert.equal(visible('PROJECT_MANAGER', row), true)
  assert.equal(visible('CREW', row), false)
})

const RoleCode = { PROJECT_MANAGER: 'PROJECT_MANAGER', SUPERVISOR: 'SUPERVISOR' }
const servicePath = '../src/api/services/'
const STRONG = '"AAAAAAAAAAE="'
const ATTEMPT = '"AAAAAAAAAAI="'
const projectId = id(10), packageId = id(11), routeId = id(12), planRevisionId = id(13)
const taskId = id(14), resultId = id(15), crewId = id(16), attemptId = id(17), policyId = id(18), key = id(19)
const lines = [{ defectId: id(20), method: 'PROOF', feasible: true, checkIds: [] }]
const plan = (kind, state) => ({
  packageId, routeId, planRevisionId, state, kind, items: kind === 'NORMAL' ? lines : [],
  fastTrackResultIds: kind === 'NORMAL' ? [] : [resultId], version: 'AAAAAAAAAAE=', canConfirm: true,
})
const execution = version => ({
  packageId, planRevisionId, taskId, state: 'DISPATCHED', round: 2, canConfirm: true, normalReviewReady: true,
  rows: [{ defectId: id(20), attemptId, version, round: 2, inherited: false, canReview: true }],
})

async function packageFixture() {
  const domain = await load(domainPath)
  const versions = await load('../src/api/versionEtag.ts')
  const dispatched = { taskId, projectId, packageId, routeId, crewId, revisionId: policyId, kind: 'NORMAL', state: 'OFFERED', version: 'AAAAAAAAAAE=', actions: [] }
  const actor = { role: RoleCode.PROJECT_MANAGER }
  const calls = []
  const mock = {
    response: undefined,
    headers: { etag: STRONG },
    apiClient: {
      get: async (path, options) => { calls.push({ method: 'GET', path, options }); return { data: mock.response, headers: mock.headers } },
      post: async (path, body, options) => { calls.push({ method: 'POST', path, body, options }); return { data: mock.response } },
    },
  }
  const shared = { ...domain, ...versions, RoleCode, apiClient: mock.apiClient, operationalProjectPath: id => '/projects/' + id }
  const field = await load(servicePath + 'pm13FieldService.ts', { ...shared, useAuthStore: { getState: () => ({ user: actor }) } })
  const { pm13Packages } = await load(servicePath + 'pm13PackageService.ts', { ...shared, ...field })
  return { pm13Packages, mock, calls, actor, dispatched }
}

test('W25 accepts the contract array when there is a method and an empty checklist', async () => {
  const { pm13Packages, mock, calls } = await packageFixture()
  mock.response = plan('NORMAL', 'SUBMITTED')
  const body = { routeId, items: lines, fastTrackResultIds: [] }
  await pm13Packages.submit(projectId, body, key)
  assert.deepEqual(calls[0].body, body)
  assert.deepEqual(calls[0].options.headers, { 'Idempotency-Key': key })
})

test('W27 rejects a partial decision and uses the original W26 ETag and key', async () => {
  const { pm13Packages, mock, calls, actor } = await packageFixture()
  actor.role = RoleCode.SUPERVISOR
  const submitted = { data: plan('NORMAL', 'SUBMITTED'), etag: STRONG }
  await assert.rejects(pm13Packages.decide(projectId, submitted, [], key))
  assert.equal(calls.length, 0)
  const items = [{ defectId: lines[0].defectId, decision: 'RETURN', reason: 'Phương án chưa đủ.' }]
  mock.response = { packageId, planRevisionId, state: 'RETURNED' }
  await pm13Packages.decide(projectId, submitted, items, key)
  await pm13Packages.decide(projectId, submitted, items, key)
  assert.deepEqual(calls[0], calls[1])
  assert.deepEqual(calls[0].options.headers, { 'If-Match': STRONG, 'Idempotency-Key': key })
})

test('W28 requires one unlocked task and rejects a receipt for another Crew', async () => {
  const { pm13Packages, mock, calls, dispatched } = await packageFixture()
  const approved = { data: plan('NORMAL', 'APPROVED'), etag: STRONG }
  const request = { crewId, expectedRevisionId: policyId, endsAt: '2026-12-18T08:00:00Z' }
  await assert.rejects(pm13Packages.dispatch(projectId, approved, { ...request, heldByTaskId: id(25) }, key))
  assert.equal(calls.length, 0)
  mock.response = { ...dispatched, crewId: id(99) }
  await assert.rejects(pm13Packages.dispatch(projectId, approved, request, key))
  mock.response = dispatched
  const receipt = await pm13Packages.dispatch(projectId, approved, request, key)
  assert.deepEqual(calls[1].body, { planRevisionId, ...request })
  assert.deepEqual(calls[1].options.headers, { 'If-Match': STRONG, 'Idempotency-Key': key })
  assert.equal((await pm13Packages.readDispatchedTask(projectId, approved.data, receipt)).taskId, taskId)
  assert.equal(calls[2].path, '/projects/' + projectId + '/crew-tasks/' + taskId)
})

test('W30 rejects inherited or stale attempts and sends the current attempt version', async () => {
  const { pm13Packages, mock, calls } = await packageFixture()
  const data = execution('AAAAAAAAAAI=')
  const body = { decision: 'ACCEPT' }
  for (const row of [{ ...data.rows[0], inherited: true }, { ...data.rows[0], round: 1 }]) {
    await assert.rejects(pm13Packages.review(projectId, { ...data, rows: [row] }, attemptId, body, key))
  }
  assert.equal(calls.length, 0)
  mock.response = { attemptId, state: 'ACCEPTED' }
  await pm13Packages.review(projectId, data, attemptId, body, key)
  assert.deepEqual(calls[0].options.headers, { 'If-Match': ATTEMPT, 'Idempotency-Key': key })
})

test('W31 confirms only SUP and separates Fast Track plan ETag from NORMAL round ETag', async () => {
  const { pm13Packages, mock, calls, actor } = await packageFixture()
  const fast = { data: plan('FAST_TRACK_ONLY', 'SUBMITTED'), etag: STRONG }
  const normal = { data: plan('NORMAL', 'DISPATCHED'), etag: STRONG }
  await assert.rejects(pm13Packages.confirm(projectId, fast, undefined, key))
  assert.equal(calls.length, 0)
  actor.role = RoleCode.SUPERVISOR
  mock.response = { packageId, state: 'CLOSED', kind: 'FAST_TRACK_ONLY', routeReleased: false }
  await pm13Packages.confirm(projectId, fast, undefined, key)
  assert.deepEqual(calls[0].body, { planRevisionId })
  assert.equal(calls[0].options.headers['If-Match'], STRONG)
  mock.response = { ...mock.response, routeReleased: true }
  await assert.rejects(pm13Packages.confirm(projectId, fast, undefined, key))
  mock.response = { packageId, taskId, state: 'CLOSED', round: 2, routeReleased: true }
  await pm13Packages.confirm(projectId, normal, { data: execution('AAAAAAAAAAI='), etag: ATTEMPT }, key)
  assert.deepEqual(calls[2].body, { planRevisionId, round: 2 })
  assert.equal(calls[2].options.headers['If-Match'], ATTEMPT)
})

test('W26 rejects a weak or mismatched ETag for a subsequent write', async () => {
  const { pm13Packages, mock } = await packageFixture()
  mock.response = plan('NORMAL', 'SUBMITTED')
  assert.equal((await pm13Packages.plan(projectId, packageId)).etag, STRONG)
  for (const etag of ['W/' + STRONG, ATTEMPT]) {
    mock.headers = { etag }
    assert.equal((await pm13Packages.plan(projectId, packageId)).etag, null)
  }
})

test('W31 refreshes Report membership after the receipt even if route readback fails', async () => {
  const { refreshPackageReadback } = await load('../src/pages/(pm)/repair-proposals/OperationalPackageDetail.tsx')
  const calls = []
  let current = true
  const actions = {
    isCurrent: () => current,
    refreshCases: async () => calls.push('cases'),
    lookupCases: async () => (calls.push('find case'), true),
    refreshRoute: async () => { calls.push('route'); throw new Error('route read failed') },
  }
  await assert.rejects(refreshPackageReadback(actions), /route read failed/)
  assert.equal(calls.filter(value => value === 'cases').length, 2)
  calls.length = 0
  current = false
  await refreshPackageReadback(actions)
  assert.deepEqual(calls, [])
})

test('a failed project refetch hides previously authorized projects and blocks a link', async () => {
  const { useOperationalScope } = await load('../src/pages/(pm)/field-tasks/OperationalControls.tsx', {
    useSearchParams: () => [new URLSearchParams({ projectId }), () => {}],
    useAuthStore: selector => selector({ user: { role: 'PROJECT_MANAGER', id: id(40) }, authEpoch: 1 }),
    projectCatalogQuery: () => ({}),
    useQuery: () => ({ isSuccess: false, isError: true, error: { response: { status: 403 } }, data: [{ id: projectId }] }),
  })
  assert.equal(useOperationalScope().projectId, '')
  assert.deepEqual(useOperationalScope().projects, [])
})
