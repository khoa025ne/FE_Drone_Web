import { useAuthStore } from '../../store/authStore'
import { RoleCode } from '../../types/enums'
import { apiClient } from '../client'

interface CaseInboxRow {
  caseId: string
  reportId: string
  caseCode?: string | null
  reportCode?: string | null
  version: string
  queuedAt: string
}

export interface RoutingInboxRow extends CaseInboxRow {
  state: 'AWAITING_ROUTING'
}

export interface VerificationInboxRow extends CaseInboxRow {
  projectId: string
  pointId: string
  routeId: string | null
  candidateRouteIds: string[]
  ready: boolean
  isHistorical: boolean
  missingReason?: string | null
  status: string
}

interface Page<T> { items: T[]; nextCursor?: string | null }
export const caseInboxUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
function checkPage<T extends CaseInboxRow>(data: Page<T>) {
  if (!Array.isArray(data?.items) || (data.nextCursor != null && (typeof data.nextCursor !== 'string' || !data.nextCursor)) ||
      data.items.some(row => !caseInboxUuid(row?.caseId) || !caseInboxUuid(row.reportId) ||
        typeof row.version !== 'string' || !row.version || typeof row.queuedAt !== 'string' || !Number.isFinite(Date.parse(row.queuedAt)))) {
    throw new Error('Hàng chờ trả dữ liệu sai hợp đồng.')
  }
}

export async function readOperationalCaseInbox(projectId: string | undefined, params: {
  search?: string; cursor?: string; status?: string; history?: 'ACTIVE' | 'HISTORICAL' | 'ALL'
}, signal?: AbortSignal): Promise<Page<RoutingInboxRow | VerificationInboxRow>> {
  const actor = useAuthStore.getState()
  const checkSession = () => {
    const current = useAuthStore.getState()
    if (signal?.aborted || current.authEpoch !== actor.authEpoch || current.user?.id !== actor.user?.id ||
      current.user?.role !== actor.user?.role || !current.isAuthenticated) throw new Error('Phiên đọc hàng chờ đã thay đổi.')
  }
  checkSession()
  const page = { search: params.search?.trim() || undefined, cursor: params.cursor, limit: 25 }
  if (actor.user?.role === RoleCode.SUPERVISOR && projectId === undefined) {
    const { data } = await apiClient.get<Page<RoutingInboxRow>>('/operations/routing-inbox', { signal, params: page })
    checkSession()
    checkPage(data)
    if (data.items.some(row => row.state !== 'AWAITING_ROUTING')) throw new Error('Hàng chờ chứa hồ sơ ngoài trạng thái điều phối.')
    return data
  }
  if (actor.user?.role !== RoleCode.PROJECT_MANAGER || !caseInboxUuid(projectId)) throw new Error('Chọn dự án có quyền PM để đọc hàng chờ xác minh.')
  const history = params.history ?? 'ACTIVE'
  const { data } = await apiClient.get<Page<VerificationInboxRow>>(
    `/projects/${projectId}/operations/verification-inbox`, { signal, params: { ...page, history, status: params.status } })
  checkSession()
  checkPage(data)
  if (data.items.some(row => row.projectId !== projectId || !caseInboxUuid(row.pointId) || typeof row.ready !== 'boolean' ||
    typeof row.isHistorical !== 'boolean' || (history === 'ACTIVE' && row.isHistorical) ||
    (row.routeId != null && !caseInboxUuid(row.routeId)) || !Array.isArray(row.candidateRouteIds) || !row.candidateRouteIds.every(caseInboxUuid))) {
    throw new Error('Điểm xác minh không khớp dự án hoặc trạng thái đang đọc.')
  }
  return data
}

export async function findVerificationInboxPoint(projectId: string, caseId: string, reportId: string, pointId: string, signal?: AbortSignal) {
  if (![projectId, caseId, reportId, pointId].every(caseInboxUuid)) return undefined
  const seen = new Set<string>()
  let cursor: string | undefined
  do {
    const page = await readOperationalCaseInbox(projectId, { search: reportId, history: 'ACTIVE', cursor }, signal)
    const exact = page.items.find((row): row is VerificationInboxRow => 'pointId' in row &&
      row.caseId === caseId && row.reportId === reportId && row.pointId === pointId)
    if (exact) return exact
    cursor = page.nextCursor ?? undefined
    if (cursor && seen.has(cursor)) throw new Error('Cursor hàng chờ xác minh bị lặp.')
    if (cursor) seen.add(cursor)
  } while (cursor)
  return undefined
}
