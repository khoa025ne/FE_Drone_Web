import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transform } from 'esbuild'

const id = (tail) => `11111111-1111-4111-8111-${String(tail).padStart(12, '0')}`
const projectId = id(1), routeId = id(2), sectionId = id(3), sectionVersionId = id(4)

async function load(path, dependencies) {
  const source = await readFile(new URL(`../src/${path}.ts`, import.meta.url), 'utf8')
  const { code } = await transform(source, { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', code)(module, module.exports, key => dependencies[key])
  return module.exports
}

const auth = { authEpoch: 15, isAuthenticated: true, user: { id: id(9), role: 'PROJECT_MANAGER' } }
const enums = { RoleCode: { PROJECT_MANAGER: 'PROJECT_MANAGER', SUPERVISOR: 'SUPERVISOR', REPAIR_CREW: 'REPAIR_CREW' } }
const authDependency = { useAuthStore: { getState: () => auth } }

test('W39 and operations/routes use distinct reads, preserve version and lock codes, reject an unrelated detail', async () => {
  const expiry = '2027-01-01T00:00:00+07:00'
  const route = {
    routeId, geometryVersion: 'pinned-v1', warrantyEndsAt: expiry,
    centerline: [[108, 16], [108.038, 16]],
    sections: [{ sectionId, roadSectionVersionId: sectionVersionId, fromM: 0, toM: 4000, widthM: 6, warrantyEndsAt: expiry }],
    requiredStrips: [{ sectionId, stripId: 'left', fromM: 0, toM: 4000 }],
  }
  const taskId = id(5)
  const listed = {
    projectId, routeId, geometryVersion: 'pinned-v1', warrantyEndsAt: expiry, locked: true,
    heldByTaskId: taskId, heldByTaskCode: 'K7M3P',
    sections: [{ ordinal: 1, roadSectionId: sectionId, roadSectionVersionId: sectionVersionId, fromM: 0, toM: 4000 }],
    holds: [{ taskId, taskCode: 'K7M3P', holdingRouteId: routeId, sharedRoadSectionIds: [sectionId] }],
  }
  const requests = []
  let detail = route
  const apiClient = { get: async (path, config) => {
    requests.push([path, config.params])
    return { data: path.endsWith('/operations/routes')
      ? { items: [listed], nextCursor: 'c+2', asOf: '2026-12-17T00:00:00Z' } : detail }
  } }
  const service = await load('api/services/operationalRouteService', {
    '../client': { apiClient }, '../../store/authStore': authDependency, '../../types/enums': enums,
  })
  assert.deepEqual(await service.getOperationalRoute(projectId, routeId), route)
  assert.equal((await service.listOperationalRoutes(projectId, { search: ' K7M3P ', locked: true })).items[0].holds[0].taskCode, 'K7M3P')
  assert.deepEqual(requests.map(([path]) => path), [
    `/projects/${projectId}/routes/${routeId}`, `/projects/${projectId}/operations/routes`,
  ])
  assert.equal(requests[1][1].search, 'K7M3P')
  detail = { ...route, routeId: sectionId }
  await assert.rejects(service.getOperationalRoute(projectId, routeId), /tuyến/i)
})

test('W40 searches before cursor within the selected route and supports Crew and Operator', async () => {
  const requests = []
  const apiClient = { get: async (path, config) => {
    requests.push([path, config.params])
    return { data: { items: [{ userId: id(7), displayName: 'Nhân sự QA' }], nextCursor: 'n+2' } }
  } }
  const { personnelService } = await load('api/services/personnelService', {
    '../client': { apiClient }, '../../store/authStore': authDependency, '../../types/enums': enums,
  })
  assert.deepEqual(await personnelService.fetchOperationalAssignees(projectId, { routeId, role: 'OPERATOR', search: ' Đăng ', cursor: 'n+1', sort: 'name', limit: 2 }),
    { items: [{ userId: id(7), displayName: 'Nhân sự QA' }], nextCursor: 'n+2' })
  assert.deepEqual(requests, [[`/projects/${projectId}/assignees`, { routeId, role: 'OPERATOR', search: 'Đăng', cursor: 'n+1', sort: 'name', limit: 2 }]])
  await assert.rejects(personnelService.fetchOperationalAssignees(projectId, { routeId: 'bad', role: 'CREW' }), /tuyến/i)
  assert.equal(requests.length, 1)
})

test('Report readPage preserves server codes and independent progress while full membership still traverses the cursor', async () => {
  const caseId = id(30), firstReport = id(31), secondReport = id(32)
  const report = (reportId, reportCode, progress) => ({ caseId, reportId, caseCode: 'K7M3P', reportCode, progress })
  const repaired = { publicStatus: 'REPAIRED', completed: 2, total: 2, complete: true }
  const processing = { publicStatus: 'PROCESSING', completed: 0, total: 0, complete: false }
  const requests = []
  const apiClient = { get: async (_path, { params }) => {
    requests.push(params)
    return { data: params.cursor || params.search
      ? { items: [report(secondReport, 'X2W3N', processing)], nextCursor: null }
      : { items: [report(firstReport, 'A2W3N', repaired)], nextCursor: 'more' } }
  } }
  const service = await load('api/services/caseReportService', {
    '../client': { apiClient }, '../../store/authStore': authDependency,
  })
  const found = await service.caseReportService.readPage(caseId, { search: ' x2w3n ' })
  assert.equal(found.items[0].reportCode, 'X2W3N')
  assert.deepEqual(found.items[0].progress, processing)
  assert.equal(requests[0].search, 'x2w3n')
  assert.deepEqual((await service.caseReportService.read(caseId)).map(item => item.progress), [repaired, processing])
  assert.equal(requests[2].cursor, 'more')
  await service.assertCaseReportMember(caseId, secondReport)
})

test('B08 membership is effective only between the two Vietnam midnight boundaries', async () => {
  const user = { id: id(10), role: 'SUPERVISOR' }
  const member = { userId: id(11), membershipId: id(12), role: 'CREW', status: 'ACTIVE', validFrom: '2026-12-17', validTo: '2026-12-18' }
  let asOf = '2026-12-16T16:59:59Z'
  const { readPersonnelDetail } = await load('api/services/personnelDetailRead', {
    '../client': { apiClient: { get: async () => ({ data: { items: [member], asOf } }) } },
    '../../store/authStore': { useAuthStore: { getState: () => ({ user, authEpoch: 1 }) } },
    '../../types/enums': enums,
    '../../utils/mapConcurrent': { mapConcurrent: async (items, _limit, fn) => Promise.all(items.map(fn)) },
    './personnelScreen': {
      personnelSnapshot: async () => ({ account: { id: member.userId, role: 'REPAIR_CREW' } }),
      readPersonnelProjects: async () => [{ id: projectId, name: 'Tuyến' }],
    },
  })
  assert.equal((await readPersonnelDetail(member.userId)).assignments.length, 0)
  asOf = '2026-12-16T17:00:00Z'
  assert.equal((await readPersonnelDetail(member.userId)).assignments.length, 1)
  asOf = '2026-12-17T16:59:59Z'
  assert.equal((await readPersonnelDetail(member.userId)).assignments.length, 1)
  asOf = '2026-12-17T17:00:00Z'
  assert.equal((await readPersonnelDetail(member.userId)).assignments.length, 0)
})

test('W37 resolves the exact Case, Report and point across cursors', async () => {
  const caseId = id(80), reportId = id(81), pointId = id(82)
  const row = { caseId, reportId, pointId, projectId, version: 'v1', queuedAt: '2026-12-17T00:00:00Z',
    routeId, candidateRouteIds: [routeId], ready: false, isHistorical: false, status: 'OPEN' }
  const requests = []
  const apiClient = { get: async (path, { params }) => {
    requests.push([path, params])
    return { data: params.cursor ? { items: [row], nextCursor: null }
      : { items: [{ ...row, pointId: id(83) }], nextCursor: 'page-2' } }
  } }
  const inbox = await load('api/services/operationalCaseInboxService', {
    '../client': { apiClient }, '../../store/authStore': authDependency, '../../types/enums': enums,
  })
  assert.deepEqual(await inbox.findVerificationInboxPoint(projectId, caseId, reportId, pointId), row)
  assert.deepEqual(requests.map(([path, params]) => [path, params.search, params.history, params.cursor]), [
    [`/projects/${projectId}/operations/verification-inbox`, reportId, 'ACTIVE', undefined],
    [`/projects/${projectId}/operations/verification-inbox`, reportId, 'ACTIVE', 'page-2'],
  ])
})

test('W15 splits a verified point linked outside the loaded page and uses W14 ETag while W11 uses W10 ETag', async () => {
  const caseId = id(80), reportId = id(81), pointId = id(82)
  const evidenceId = id(83), fileId = id(84), defectId = id(85), resultId = id(86), replayKey = id(87)
  const otherReportId = id(88)
  const point = { pointId, resultId, roadSectionVersionId: sectionVersionId, ready: true, defectIds: [defectId],
    evidenceRefs: [{ fileId, sourceId: pointId, evidenceId }] }
  const card = { caseId, projectId, routeId, version: 'case-v1', ready: true, readyPoints: 1, totalPoints: 1,
    suggestedOutcome: 'CONFIRMED', evidenceIds: [evidenceId], defectIds: [defectId],
    reports: [{ reportId: otherReportId, points: [] }, { reportId, points: [point] }] }
  const posts = []
  const apiClient = {
    get: async path => path.endsWith('/verification')
      ? { data: card, headers: { etag: '"case-v1"' } }
      : { data: { items: [], version: 'worklist-v2', nextCursor: 'second-page' }, headers: { etag: '"worklist-v2"' } },
    post: async (path, body, { headers }) => {
      posts.push({ path, body, headers })
      return { data: path.endsWith('/source-decisions')
        ? { defectId, affectedReportIds: [reportId], version: 'worklist-v3' }
        : { id: caseId, status: 'CONCLUDED', version: 'case-v2' } }
    },
  }
  const service = await load('api/services/operationalCaseService', {
    '../client': { apiClient }, '../../store/authStore': authDependency, '../../types/enums': enums,
    './operationalCaseInboxService': { caseInboxUuid: value => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value) },
  })
  const verification = await service.readVerificationCase(caseId, projectId)
  const worklist = await service.readCaseDefectWorklist(projectId, routeId)
  const split = { action: 'SPLIT', targetDefectId: null, reason: 'Tách nguồn đã xác minh', classification: { defectTypeCode: 'TEST', severity: 'LOW' } }
  await assert.rejects(service.decideVerificationSource(verification, point, id(89), worklist, split, replayKey), /tuyến/)
  await service.decideVerificationSource(verification, point, routeId, worklist, split, replayKey)
  await service.concludeOperationalCase(verification, 'Đã xác minh điểm', replayKey)
  assert.deepEqual(posts.map(post => post.headers), [
    { 'If-Match': '"worklist-v2"', 'Idempotency-Key': replayKey },
    { 'If-Match': '"case-v1"', 'Idempotency-Key': replayKey },
  ])
  assert.deepEqual(posts[0].body.sourceIds, [pointId])
  assert.deepEqual(posts[0].body.evidenceFileIds, [fileId])
  assert.deepEqual(posts[1].body.evidenceIds, [evidenceId])
  assert.deepEqual(posts[1].body.defectIds, [defectId])
})
