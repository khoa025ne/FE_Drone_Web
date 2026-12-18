import { useAuthStore } from '../../store/authStore'
import { RoleCode } from '../../types/enums'
import { apiClient } from '../client'

interface Chainage {
  fromM: number
  toM: number
}

export interface OperationalRoute {
  routeId: string
  geometryVersion: string
  centerline: [number, number][]
  sections: (Chainage & { sectionId: string; roadSectionVersionId: string; widthM: number; warrantyEndsAt: string })[]
  warrantyEndsAt: string
  requiredStrips?: (Chainage & { sectionId: string; stripId: string })[]
}

export interface OperationalRouteListItem {
  projectId: string
  routeId: string
  geometryVersion: string
  warrantyEndsAt: string
  locked: boolean
  heldByTaskId?: string | null
  heldByTaskCode?: string | null
  sections: (Chainage & { ordinal: number; roadSectionId: string; roadSectionVersionId: string; code?: string | null; name?: string | null })[]
  holds: { taskId: string; taskCode?: string | null; holdingRouteId: string; sharedRoadSectionIds: string[] }[]
}

const uuid = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
const timestamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const chainage = (value: Chainage) => Number.isFinite(value?.fromM) && Number.isFinite(value?.toM) && value.fromM >= 0 && value.toM > value.fromM
export const isWgs84Position = (value: unknown): value is [number, number] => Array.isArray(value) && value.length === 2 &&
  Number.isFinite(value[0]) && Number.isFinite(value[1]) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90

export async function getOperationalRoute(projectId: string, routeId: string, signal?: AbortSignal): Promise<OperationalRoute> {
  if (!uuid(projectId) || !uuid(routeId)) throw new Error('Thiếu định danh dự án hoặc tuyến hợp lệ.')
  const epoch = useAuthStore.getState().authEpoch
  const { data } = await apiClient.get<OperationalRoute>(`/projects/${projectId}/routes/${routeId}`, { signal })
  if (signal?.aborted || epoch !== useAuthStore.getState().authEpoch) throw new Error('Phiên đọc tuyến đã thay đổi.')
  if (typeof data?.routeId !== 'string' || data.routeId.toLowerCase() !== routeId.toLowerCase() || typeof data.geometryVersion !== 'string' || !data.geometryVersion ||
    !Array.isArray(data.centerline) || data.centerline.length < 2 || !data.centerline.every(isWgs84Position) ||
    !timestamp(data.warrantyEndsAt) || !Array.isArray(data.sections) || !data.sections.every(section => chainage(section) &&
      uuid(section.sectionId) && uuid(section.roadSectionVersionId) && Number.isFinite(section.widthM) && section.widthM > 0 && timestamp(section.warrantyEndsAt))) {
    throw new Error('Thông tin hình học hoặc phiên bản đoạn đường không khớp tuyến đã chọn.')
  }
  const sectionIds = new Set(data.sections.map(section => section.sectionId.toLowerCase()))
  if (data.requiredStrips !== undefined && (!Array.isArray(data.requiredStrips) || !data.requiredStrips.every(strip =>
    chainage(strip) && typeof strip.sectionId === 'string' && sectionIds.has(strip.sectionId.toLowerCase()) && typeof strip.stripId === 'string' && strip.stripId))) {
    throw new Error('Dữ liệu dải bay không khớp các đoạn đường thuộc tuyến.')
  }
  return data
}

export async function listOperationalRoutes(projectId: string, params: {
  search?: string; locked?: boolean; holdingTaskId?: string; cursor?: string; limit?: number
} = {}, signal?: AbortSignal): Promise<{ items: OperationalRouteListItem[]; nextCursor?: string | null; asOf: string }> {
  if (!uuid(projectId) || (params.holdingTaskId !== undefined && !uuid(params.holdingTaskId))) throw new Error('Thiếu định danh dự án hoặc việc giữ tuyến hợp lệ.')
  const epoch = useAuthStore.getState().authEpoch
  const { data } = await apiClient.get<{ items: OperationalRouteListItem[]; nextCursor?: string | null; asOf: string }>(
    `/projects/${projectId}/operations/routes`, { params: { ...params, search: params.search?.trim() || undefined }, signal })
  if (signal?.aborted || epoch !== useAuthStore.getState().authEpoch) throw new Error('Phiên đọc danh sách tuyến đã thay đổi.')
  if (!Array.isArray(data?.items) || !timestamp(data.asOf) || (data.nextCursor != null && (typeof data.nextCursor !== 'string' || !data.nextCursor)) ||
    !data.items.every(item => item && typeof item.projectId === 'string' && item.projectId.toLowerCase() === projectId.toLowerCase() && uuid(item.routeId) &&
      typeof item.geometryVersion === 'string' && item.geometryVersion && timestamp(item.warrantyEndsAt) && typeof item.locked === 'boolean' &&
      (item.heldByTaskId == null || uuid(item.heldByTaskId)) && (item.heldByTaskCode == null || typeof item.heldByTaskCode === 'string') &&
      Array.isArray(item.sections) && item.sections.every(section => chainage(section) && uuid(section.roadSectionId) && uuid(section.roadSectionVersionId)) &&
      Array.isArray(item.holds) && item.holds.every(hold => hold && uuid(hold.taskId) && uuid(hold.holdingRouteId) &&
        (hold.taskCode == null || typeof hold.taskCode === 'string') && Array.isArray(hold.sharedRoadSectionIds) && hold.sharedRoadSectionIds.every(uuid)))) {
    throw new Error('Danh sách tuyến hoặc khóa tuyến không khớp dữ liệu dự án.')
  }
  return data
}

export interface RouteCandidateWidthSegment {
  fromM: number
  toM: number
  widthM: number
}

export interface RouteCandidateItem {
  roadSectionId: string
  roadSectionVersionId?: string | null
  segmentSetId?: string | null
  start?: [number, number] | null
  end?: [number, number] | null
  lengthM?: number | null
  warrantyEndsAt?: string | null
  widthProfile: RouteCandidateWidthSegment[]
  warnings: string[]
  routeIds: string[]
}

export interface RouteCandidatesPage {
  items: RouteCandidateItem[]
  nextCursor?: string | null
}

const KNOWN_ROUTE_WARNING_LABELS: Record<string, string> = {
  route_source_geometry_missing: 'Thiếu hình học tim tuyến',
  route_source_not_published: 'Phân đoạn chưa công bố (PUBLISHED)',
  route_source_width_missing: 'Thiếu dữ liệu bề rộng mặt đường',
  route_source_projection_unavailable: 'Chưa sẵn sàng phép chiếu tuyến',
  route_source_width_invalid: 'Bề rộng mặt đường không hợp lệ',
  route_source_warranty_missing: 'Thiếu thông tin thời hạn bảo hành',
  route_source_offsets_invalid: 'Lý trình đoạn không hợp lệ',
}

const BLOCKING_ROUTE_WARNINGS = new Set([
  'route_source_geometry_missing',
  'route_source_not_published',
  'route_source_width_missing',
  'route_source_projection_unavailable',
  'route_source_width_invalid',
  'route_source_offsets_invalid',
])

export function formatRouteCandidateWarning(code: string): string {
  return KNOWN_ROUTE_WARNING_LABELS[code] || code
}

export function isRouteCandidateCreatable(item: RouteCandidateItem): boolean {
  if (!uuid(item.roadSectionId) || !uuid(item.roadSectionVersionId) || !uuid(item.segmentSetId)) {
    return false
  }
  if (!Array.isArray(item.widthProfile) || item.widthProfile.length === 0) {
    return false
  }
  return !(item.warnings || []).some(w => BLOCKING_ROUTE_WARNINGS.has(w))
}

/**
 * GET /api/v1/projects/{projectId}/route-candidates (PM-only per BE clarification C01/C02).
 * limit default 50 (1..100); cursor is UUID format D.
 */
export async function listRouteCandidates(
  projectId: string,
  params: { limit?: number; cursor?: string } = {},
  signal?: AbortSignal,
): Promise<RouteCandidatesPage> {
  const actor = useAuthStore.getState()
  if (!actor.isAuthenticated || actor.user?.role !== RoleCode.PROJECT_MANAGER) {
    throw new Error('Chỉ Chỉ huy trưởng dự án (PM) có quyền đọc danh sách ứng viên tuyến R4.')
  }
  if (!uuid(projectId)) throw new Error('Mã dự án không hợp lệ.')
  const limit = params.limit ?? 50
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('Tham số limit phải nằm trong khoảng 1..100.')
  }
  if (params.cursor !== undefined && !uuid(params.cursor)) {
    throw new Error('Cursor ứng viên tuyến phải là UUID hợp lệ.')
  }
  const { data } = await apiClient.get<RouteCandidatesPage>(
    `/projects/${projectId}/route-candidates`,
    { params: { limit, ...(params.cursor ? { cursor: params.cursor } : {}) }, signal },
  )
  const current = useAuthStore.getState()
  if (signal?.aborted || current.authEpoch !== actor.authEpoch || current.user?.id !== actor.user?.id) {
    throw new Error('Phiên đọc ứng viên tuyến đã thay đổi.')
  }
  if (!data || !Array.isArray(data.items) || (data.nextCursor != null && !uuid(data.nextCursor))) {
    throw new Error('Danh sách ứng viên tuyến trả sai contract.')
  }
  return { items: data.items, nextCursor: data.nextCursor ?? null }
}
