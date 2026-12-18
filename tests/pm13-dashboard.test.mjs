import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { transform } from 'esbuild'

const requests = []
const client = { async get(path, config) {
  requests.push({ path, config })
  return { data: path.endsWith('/summary')
    ? { asOf: '2026-12-17T00:00:00+07:00', totals: {}, projects: [] }
    : { items: [], nextCursor: null } }
} }

async function loadModule(path, dependencies = {}) {
  const source = await readFile(new URL(`../src/${path}.ts`, import.meta.url), 'utf8')
  const { code } = await transform(source, { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', code)(module, module.exports, name => dependencies[name])
  return module.exports
}

async function loadService() {
  return loadModule('api/services/operationsDashboardService', {
    '../client': { apiClient: client },
    '@tanstack/react-query': { queryOptions: options => options },
    '../../utils/operationsSourceLink': await loadModule('utils/operationsSourceLink'),
  })
}

test('dashboard summary partitions cache and uses repeated project IDs and explicit offset dates', async () => {
  const { operationsSummaryQuery } = await loadService()
  const from = '2026-12-17T00:00:00+07:00'
  const to = '2026-12-18T00:00:00+07:00'
  const options = operationsSummaryQuery(3, 'pm1', 'PROJECT_MANAGER', { projectIds: ['b', 'a', 'b'], from, to })
  assert.deepEqual(options.queryKey, ['operations-summary', 3, 'pm1', 'PROJECT_MANAGER', ['a', 'b'], from, to])
  await options.queryFn({})
  assert.deepEqual(requests.at(-1).config.params, { projectIds: ['a', 'b'], from, to })
  assert.equal(requests.at(-1).config.paramsSerializer.indexes, null)
  await assert.rejects(() => operationsSummaryQuery(3, 'pm1', 'PROJECT_MANAGER', { from: to, to: from }).queryFn({}))
})

test('schedule and verified defect destinations retain IDs, role and scope', async () => {
  const { operationsScheduleTarget, readOperationsSchedule, readVerifiedDefects } = await loadService()
  const row = { sourceKind: 'DRONE_MISSION', projectId: 'p', targetId: 'm', missionId: 'm' }
  assert.equal(operationsScheduleTarget(row, 'pm'), '/pm/drone-mission/m?projectId=p')
  assert.equal(operationsScheduleTarget(row, 'sup'), null)
  assert.equal(operationsScheduleTarget({ ...row, sourceKind: 'CREW_TASK', targetId: 'task' }, 'pm'),
    '/pm/field-tasks?projectId=p&tab=tasks&taskId=task')
  await readOperationsSchedule('from', 'to', 'p', 'next')
  assert.equal(requests.at(-1).path, '/projects/p/operations/schedule')
  assert.deepEqual(requests.at(-1).config.params, { from: 'from', to: 'to', limit: 25, cursor: 'next' })
  await readVerifiedDefects('p', ' ABC23 ', 'next')
  assert.equal(requests.at(-1).path, '/projects/p/operations/defects')
  assert.deepEqual(requests.at(-1).config.params, { search: 'ABC23', status: 'VERIFIED', limit: 25, cursor: 'next' })
})

test('Crew result sources link to W22 only when the source supplies the task', async () => {
  const { operationsSourceLink } = await loadModule('utils/operationsSourceLink')
  assert.equal(operationsSourceLink('/pm', 'CREW_RESULT', 'project', 'result', 'task'),
    '/pm/field-tasks?projectId=project&tab=results&taskId=task&resultId=result')
  assert.equal(operationsSourceLink('/pm', 'CREW_RESULT', 'project', 'result'), undefined)
})

test('absent operational counts stay distinct from zero and empty denominators', async () => {
  const { operationsProgressText } = await loadService()
  assert.equal(operationsProgressText(null, 2, 'Trống'), 'Chưa có dữ liệu')
  assert.equal(operationsProgressText(null, 0, 'Trống'), 'Trống')
  assert.equal(operationsProgressText(0, 2, 'Trống'), '0/2')
})

test('supervisor approval counts support the PM13 release notes and additive schema', async () => {
  const { supervisorApprovalCounts } = await loadService()
  const counts = { newPlans: 0, resubmittedPlans: 2 }
  assert.deepEqual(supervisorApprovalCounts({ pendingApproval: counts }), counts)
  assert.deepEqual(supervisorApprovalCounts({ pendingApproval: 2, ...counts }), counts)
  assert.deepEqual(supervisorApprovalCounts({ pendingApproval: 2 }), { newPlans: undefined, resubmittedPlans: undefined })
})
