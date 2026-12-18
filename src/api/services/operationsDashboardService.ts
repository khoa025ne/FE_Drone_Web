import { queryOptions, type QueryClient } from '@tanstack/react-query'
import { apiClient } from '../client'
import { operationsSourceLink } from '../../utils/operationsSourceLink'

interface PmOperationalCounts {
  verificationCases?: number | null
  verifiedDefects?: number | null
  pendingResults?: number | null
  returnedPackages?: number | null
  submittedCrews?: number | null
  acceptedCrews?: number | null
  completeMissions?: number | null
  missions?: number | null
}

interface SupervisorOperationalCounts {
  pendingApproval?: { newPlans?: number | null; resubmittedPlans?: number | null } | number | null
  newPlans?: number | null
  resubmittedPlans?: number | null
  pendingAcceptance?: number | null
}

interface OperationsCounts {
  pm?: PmOperationalCounts | null
  supervisor?: SupervisorOperationalCounts | null
}

export interface OperationsProject extends OperationsCounts {
  projectId: string
  projectCode?: string | null
  name?: string | null
  mapRoutes?: {
    routeId: string
    geometryVersion: string
    start: [number, number] | null
    roadSectionIds: string[]
  }[] | null
  warranties?: {
    warrantyId: string
    scope: string
    roadSectionId: string | null
    warrantyEndDate: string | null
    status: string
  }[] | null
}

interface OperationsSummary {
  asOf: string
  totals: OperationsCounts
  projects: OperationsProject[]
}

interface OperationsSummaryScope {
  projectIds?: readonly string[]
  from?: string
  to?: string
}

export function supervisorApprovalCounts(supervisor: SupervisorOperationalCounts) {
  const grouped = supervisor.pendingApproval
  return grouped && typeof grouped === 'object' ? grouped : {
    newPlans: supervisor.newPlans,
    resubmittedPlans: supervisor.resubmittedPlans,
  }
}

export const operationsSummaryKey = (authEpoch: number, actorId?: string, role?: string) =>
  ['operations-summary', authEpoch, actorId, role] as const

export const operationsScheduleKey = (authEpoch: number, actorId?: string, role?: string) =>
  ['operations-schedule', authEpoch, actorId, role] as const

export function refreshOperationsDashboard(client: QueryClient, authEpoch: number, actorId?: string, role?: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: operationsSummaryKey(authEpoch, actorId, role) }),
    client.invalidateQueries({ queryKey: operationsScheduleKey(authEpoch, actorId, role) }),
  ])
}

export function operationsSummaryQuery(
  authEpoch: number,
  actorId: string | undefined,
  role: string | undefined,
  { projectIds, from, to }: OperationsSummaryScope = {},
) {
  const ids = [...new Set(projectIds ?? [])].sort()
  return queryOptions({
    queryKey: [...operationsSummaryKey(authEpoch, actorId, role), ids, from, to],
    enabled: Boolean(actorId && (role === 'PROJECT_MANAGER' || role === 'SUPERVISOR')),
    queryFn: async ({ signal }): Promise<OperationsSummary> => {
      if ((from && !Number.isFinite(Date.parse(from))) ||
          (to && !Number.isFinite(Date.parse(to))) ||
          (from && to && Date.parse(from) >= Date.parse(to))) {
        throw new Error('Khoảng thời gian tiến độ không hợp lệ.')
      }
      const { data } = await apiClient.get<OperationsSummary>('/projects/operations/summary', {
        params: { projectIds: ids, from, to },
        paramsSerializer: { indexes: null },
        signal,
      })
      if (!data || typeof data.asOf !== 'string' || !Number.isFinite(Date.parse(data.asOf)) ||
          !data.totals || !Array.isArray(data.projects)) {
        throw new Error('Không đọc được dữ liệu tổng quan theo dự án.')
      }
      return data
    },
  })
}

export interface OperationsScheduleItem {
  id: string
  projectId: string
  targetId: string
  sourceKind: string | null
  dueAt: string
  taskCode?: string | null
  missionId?: string | null
  missionCode?: string | null
  operatorName?: string | null
  droneName?: string | null
}

interface OperationsPage<T> {
  items: T[]
  nextCursor?: string | null
}

export async function readOperationsSchedule(
  from: string,
  to: string,
  projectId: string | undefined,
  cursor: string | undefined,
  signal?: AbortSignal,
) {
  const prefix = projectId ? `/projects/${encodeURIComponent(projectId)}` : '/projects'
  const { data } = await apiClient.get<OperationsPage<OperationsScheduleItem>>(`${prefix}/operations/schedule`, {
    params: { from, to, limit: 25, cursor },
    signal,
  })
  return readOperationsPage(data)
}

interface VerifiedDefect {
  defectId: string
  defectCode?: string | null
  typeName?: string | null
  reportedAt?: string | null
}

export async function readVerifiedDefects(projectId: string, search: string, cursor?: string, signal?: AbortSignal) {
  const { data } = await apiClient.get<OperationsPage<VerifiedDefect>>(
    `/projects/${encodeURIComponent(projectId)}/operations/defects`,
    { params: { search: search.trim() || undefined, status: 'VERIFIED', limit: 25, cursor }, signal },
  )
  return readOperationsPage(data)
}

function readOperationsPage<T>(data: OperationsPage<T>) {
  if (!Array.isArray(data?.items) || (data.nextCursor != null && !data.nextCursor)) {
    throw new Error('Không đọc được danh sách điều hành.')
  }
  return data
}

export function operationsScheduleTarget(item: OperationsScheduleItem, role: 'pm' | 'sup') {
  if (!item.projectId || !item.targetId) return null
  if (item.sourceKind === 'DEADLINE_CLOCK') {
    return `/${role}/notifications?${new URLSearchParams({ dutyProject: item.projectId, clockId: item.targetId })}#duty-clocks`
  }
  const sourceId = item.sourceKind === 'DRONE_MISSION' ? item.missionId || item.targetId : item.targetId
  return operationsSourceLink(`/${role}`, item.sourceKind, item.projectId, sourceId) ?? null
}

export function operationsProgressText(completed: number | null | undefined, total: number | null | undefined, empty: string) {
  if (total === 0) return empty
  if (completed == null || total == null) return 'Chưa có dữ liệu'
  return `${completed}/${total}`
}
