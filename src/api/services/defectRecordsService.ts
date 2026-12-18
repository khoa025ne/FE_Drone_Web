import { apiClient } from '../client'
import { useAuthStore } from '../../store/authStore'
import { RoleCode } from '../../types/enums'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type DefectRecordStatus = 'VERIFIED' | 'RESOLVED' | 'CLOSED'
export type DefectRecordSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface OperationsDefectItem {
  defectId: string
  projectId: string
  defectCode?: string | null
  defectTypeCode?: string | null
  typeName?: string | null
  severity?: string | null
  status?: string | null
  routeId?: string | null
  routeName?: string | null
  fromM?: number | null
  toM?: number | null
  reportedAt?: string | null
  updatedAt?: string | null
  heldByTaskId?: string | null
  heldByTaskCode?: string | null
  packageId?: string | null
  packageCode?: string | null
  caseIds?: string[] | null
  point?: { latitude: number; longitude: number } | null
  evidenceRefs?: { fileId: string; sourceId: string }[] | null
}

export interface OperationsDefectsQuery {
  search?: string
  status?: string
  defectTypeCode?: string
  severity?: string
  routeId?: string
  sort?: string
  limit?: number
  cursor?: string
}

export interface OperationsDefectsPage {
  items: OperationsDefectItem[]
  nextCursor: string | null
  asOf?: string | null
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim())
}

export function buildOperationsDefectsParams(query: OperationsDefectsQuery = {}): Record<string, string | number> {
  const params: Record<string, string | number> = {}
  const search = query.search?.trim()
  if (search) params.search = search
  if (query.status?.trim()) params.status = query.status.trim()
  if (query.defectTypeCode?.trim()) params.defectTypeCode = query.defectTypeCode.trim()
  if (query.severity?.trim()) params.severity = query.severity.trim()
  if (query.routeId && isValidUuid(query.routeId)) params.routeId = query.routeId.trim()
  // Sort by fromM is only valid when scoped to a routeId
  if (query.sort?.trim() && (query.sort !== 'fromM' || Boolean(params.routeId))) {
    params.sort = query.sort.trim()
  }
  const limit = query.limit ?? 25
  if (Number.isInteger(limit) && limit >= 1 && limit <= 100) {
    params.limit = limit
  }
  if (query.cursor?.trim()) params.cursor = query.cursor.trim()
  return params
}

export function buildDefectRecordDeepLink(role: RoleCode | string | undefined, projectId: string, defectId?: string): string {
  const base = role === RoleCode.SUPERVISOR || role === 'sup' ? '/sup/defect-records' : '/pm/defect-records'
  const sp = new URLSearchParams()
  if (isValidUuid(projectId)) sp.set('projectId', projectId)
  if (defectId && isValidUuid(defectId)) sp.set('defectId', defectId)
  const qs = sp.toString()
  return qs ? `${base}?${qs}` : base
}

export async function listOperationsDefects(
  projectId: string,
  query: OperationsDefectsQuery = {},
  signal?: AbortSignal,
): Promise<OperationsDefectsPage> {
  const actor = useAuthStore.getState()
  if (!actor.isAuthenticated || ![RoleCode.PROJECT_MANAGER, RoleCode.SUPERVISOR].includes(actor.user?.role as RoleCode)) {
    throw new Error('Không có quyền đọc Hồ sơ lỗi.')
  }
  if (!isValidUuid(projectId)) {
    throw new Error('Chọn dự án hợp lệ trước khi tra cứu Hồ sơ lỗi.')
  }
  const params = buildOperationsDefectsParams(query)
  const { data } = await apiClient.get<OperationsDefectsPage>(
    `/projects/${projectId}/operations/defects`,
    { params, signal },
  )
  const current = useAuthStore.getState()
  if (signal?.aborted || current.authEpoch !== actor.authEpoch || current.user?.id !== actor.user?.id || current.user?.role !== actor.user?.role) {
    throw new Error('Phiên đọc Hồ sơ lỗi đã thay đổi.')
  }
  if (
    !data ||
    !Array.isArray(data.items) ||
    (data.nextCursor != null && (typeof data.nextCursor !== 'string' || !data.nextCursor || data.nextCursor === query.cursor))
  ) {
    throw new Error('Danh sách Hồ sơ lỗi trả sai contract.')
  }
  for (const row of data.items) {
    if (!isValidUuid(row?.defectId) || (row.projectId && row.projectId.toLowerCase() !== projectId.toLowerCase())) {
      throw new Error('Dữ liệu Hồ sơ lỗi không khớp phạm vi dự án đang chọn.')
    }
  }
  return {
    items: data.items,
    nextCursor: data.nextCursor ?? null,
    asOf: data.asOf ?? null,
  }
}
