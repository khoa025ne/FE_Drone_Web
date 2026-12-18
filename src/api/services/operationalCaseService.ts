import { useAuthStore } from '../../store/authStore'
import { RoleCode } from '../../types/enums'
import { apiClient } from '../client'
import { caseInboxUuid as uuid } from './operationalCaseInboxService'

interface CasePoint { latitude: number | null; longitude: number | null; accuracyMeters: number | null }
export interface RoutingCase {
  caseId: string
  reportId: string
  caseCode?: string | null
  reportCode?: string | null
  point: CasePoint
  photoFileIds: string[]
  candidates: { projectId: string; routeId: string; centerlineDistanceM: number | null; insideEnds: boolean; eligible: boolean }[]
  evaluationVersion: string
  version: string
  etag: string
}
interface EvidenceRef { fileId: string; sourceId: string; evidenceId: string }
export interface VerificationPoint {
  pointId: string
  point?: { latitude: number; longitude: number; accuracyMeters?: number | null } | null
  roadSectionVersionId: string
  taskId?: string | null
  resultId?: string | null
  outcome?: string | null
  ready: boolean
  missingReason?: string | null
  reason?: string | null
  evidenceRefs: EvidenceRef[]
  defectIds: string[]
}
type Outcome = 'CONFIRMED' | 'NO_DEFECT' | 'NEEDS_EVIDENCE'
export interface VerificationCase {
  caseId: string
  projectId: string
  routeId: string | null
  caseCode?: string | null
  version: string
  etag: string
  ready: boolean
  readyPoints: number
  totalPoints: number
  suggestedOutcome: Outcome
  evidenceIds: string[]
  defectIds: string[]
  reports: { reportId: string; reportCode?: string | null; points: VerificationPoint[] }[]
}
export interface CaseDefectWorklist {
  projectId: string
  routeId: string
  items: { defectId: string; code: string; defectCode?: string | null; sourceIds: string[]; state: string }[]
  version: string
  etag: string
  nextCursor?: string | null
}

function scope(role: RoleCode, ids: string[], signal?: AbortSignal) {
  const actor = useAuthStore.getState()
  if (!actor.isAuthenticated || actor.user?.role !== role || !ids.every(uuid)) throw new Error('Thiếu quyền hoặc tham chiếu nghiệp vụ của hồ sơ.')
  return () => {
    const current = useAuthStore.getState()
    if (signal?.aborted || !current.isAuthenticated || current.authEpoch !== actor.authEpoch ||
      current.user?.id !== actor.user?.id || current.user?.role !== role) throw new Error('Phiên đọc hồ sơ đã thay đổi.')
  }
}

function exactEtag(etag: unknown, version: unknown): string {
  if (typeof version !== 'string' || !/^[\x21\x23-\x7e]+$/.test(version) || etag !== `"${version}"`) {
    throw new Error('Tài nguyên thiếu ETag hiện hành. Tải lại trước khi gửi.')
  }
  return etag
}

export async function readRoutingCase(caseId: string, reportId: string, signal?: AbortSignal): Promise<RoutingCase> {
  const current = scope(RoleCode.SUPERVISOR, [caseId, reportId], signal)
  const response = await apiClient.get<RoutingCase>(`/cases/${caseId}/routing`, { params: { reportId }, signal })
  current()
  const data = response.data
  if (data?.caseId !== caseId || data.reportId !== reportId || typeof data.evaluationVersion !== 'string' || !data.evaluationVersion ||
    !data.point || !Array.isArray(data.photoFileIds) || !data.photoFileIds.every(uuid) ||
    !Array.isArray(data.candidates) || data.candidates.some(route => !uuid(route?.projectId) || !uuid(route.routeId) || typeof route.eligible !== 'boolean' ||
      typeof route.insideEnds !== 'boolean' || route.centerlineDistanceM != null && !Number.isFinite(route.centerlineDistanceM))) {
    throw new Error('Dữ liệu điều phối không khớp phản ánh đã chọn.')
  }
  return { ...data, etag: exactEtag(response.headers.etag, data.version) }
}

export async function readRoutingPhoto(row: RoutingCase, fileId: string, signal?: AbortSignal): Promise<Blob> {
  const current = scope(RoleCode.SUPERVISOR, [row.caseId, row.reportId, fileId], signal)
  if (!row.photoFileIds.includes(fileId)) throw new Error('Ảnh không thuộc phản ánh đang điều phối.')
  const { data } = await apiClient.get<{ contentUrl: string; expiresAt: string; mediaType: string }>(
    `/cases/${row.caseId}/reports/${row.reportId}/files/${fileId}`, { signal })
  current()
  if (typeof data?.contentUrl !== 'string' || !(Date.parse(data.expiresAt) > Date.now()) || !['image/jpeg', 'image/png'].includes(data.mediaType)) {
    throw new Error('Quyền mở ảnh đã hết hạn hoặc ảnh chưa có định dạng hỗ trợ.')
  }
  const url = new URL(data.contentUrl, window.location.origin)
  if (url.username || url.password || (url.origin !== window.location.origin && url.protocol !== 'https:') ||
    (url.protocol !== 'http:' && url.protocol !== 'https:')) throw new Error('Địa chỉ ảnh không hợp lệ.')
  const response = await fetch(url, { signal, credentials: 'same-origin', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error' })
  if (!response.ok) throw Object.assign(new Error('Không tải được ảnh điều phối.'), { response: { status: response.status } })
  const blob = await response.blob()
  current()
  if (blob.type.split(';')[0] !== data.mediaType) throw new Error('Nội dung trả về không khớp định dạng ảnh.')
  return blob
}

export async function readVerificationCase(caseId: string, projectId: string, signal?: AbortSignal): Promise<VerificationCase> {
  const current = scope(RoleCode.PROJECT_MANAGER, [caseId, projectId], signal)
  const response = await apiClient.get<VerificationCase>(`/cases/${caseId}/verification`, { signal })
  current()
  const data = response.data
  if (data?.caseId !== caseId || data.projectId !== projectId || (data.routeId != null && !uuid(data.routeId)) ||
    typeof data.ready !== 'boolean' || !Number.isInteger(data.readyPoints) || !Number.isInteger(data.totalPoints) ||
    data.readyPoints < 0 || data.totalPoints < data.readyPoints || !['CONFIRMED', 'NO_DEFECT', 'NEEDS_EVIDENCE'].includes(data.suggestedOutcome) ||
    !Array.isArray(data.evidenceIds) || !data.evidenceIds.every(uuid) || !Array.isArray(data.defectIds) || !data.defectIds.every(uuid) ||
    !Array.isArray(data.reports) || data.reports.some(report => !uuid(report?.reportId) || !Array.isArray(report.points) ||
      report.points.some(point => !uuid(point?.pointId) || !uuid(point.roadSectionVersionId) ||
        (point.point != null && (!Number.isFinite(point.point.latitude) || Math.abs(point.point.latitude) > 90 ||
          !Number.isFinite(point.point.longitude) || Math.abs(point.point.longitude) > 180)) ||
        (point.taskId != null && !uuid(point.taskId)) || (point.resultId != null && !uuid(point.resultId)) ||
        typeof point.ready !== 'boolean' || !Array.isArray(point.evidenceRefs) ||
        point.evidenceRefs.some(ref => !uuid(ref?.evidenceId) || !uuid(ref.fileId) || !uuid(ref.sourceId)) ||
        !Array.isArray(point.defectIds) || !point.defectIds.every(uuid)))) {
    throw new Error('Nguồn xác minh không khớp hồ sơ hoặc dự án đã chọn.')
  }
  return { ...data, etag: exactEtag(response.headers.etag, data.version) }
}

export async function readCaseDefectWorklist(projectId: string, routeId: string, cursor?: string, signal?: AbortSignal): Promise<CaseDefectWorklist> {
  const current = scope(RoleCode.PROJECT_MANAGER, [projectId, routeId], signal)
  const response = await apiClient.get<CaseDefectWorklist>(`/projects/${projectId}/defects/worklist`, { params: { routeId, cursor, limit: 25 }, signal })
  current()
  const data = response.data
  if (!Array.isArray(data?.items) || (data.nextCursor != null && (typeof data.nextCursor !== 'string' || !data.nextCursor)) ||
    data.items.some(item => !uuid(item?.defectId) || !Array.isArray(item.sourceIds) || !item.sourceIds.every(uuid))) {
    throw new Error('Chưa xác minh được danh sách lỗi theo tuyến.')
  }
  return { ...data, projectId, routeId, etag: exactEtag(response.headers.etag, data.version) }
}

export async function readCaseDefectDensity(projectId: string, routeId: string, from: string, to: string, signal?: AbortSignal) {
  const current = scope(RoleCode.PROJECT_MANAGER, [projectId, routeId], signal)
  const { data } = await apiClient.get<{ distinctCount: number; points: { defectId: string; weight: number }[] }>(
    `/projects/${projectId}/routes/${routeId}/density`, { params: { from, to }, signal })
  current()
  if (!Array.isArray(data?.points) || data.points.some(point => !uuid(point?.defectId) || point.weight !== 1) ||
    new Set(data.points.map(point => point.defectId)).size !== data.distinctCount || data.points.length !== data.distinctCount) {
    throw new Error('Thống kê mật độ không khớp tập khiếm khuyết theo tuyến.')
  }
  return data
}

async function submit(role: RoleCode, ids: string[], path: string, body: object, etag: string, key: string) {
  const current = scope(role, ids)
  if (!uuid(key) || !/^"[\x21\x23-\x7e]+"$/.test(etag)) throw new Error('Thiếu khóa hoặc phiên bản của lệnh.')
  const response = await apiClient.post<{ caseId?: string; id?: string; reportId?: string; requestId?: string; state?: string;
    status?: string; version?: string; defectId?: string; affectedReportIds?: string[] }>(path, body, {
    headers: { 'If-Match': etag, 'Idempotency-Key': key },
  })
  current()
  return response.data
}

export async function routeCase(row: RoutingCase, projectId: string, routeId: string, key: string) {
  if (!row.candidates.some(candidate => candidate.projectId === projectId && candidate.routeId === routeId && candidate.eligible)) {
    throw new Error('Chọn tuyến đủ điều kiện trong kết quả điều phối hiện hành.')
  }
  const data = await submit(RoleCode.SUPERVISOR, [row.caseId, row.reportId, projectId, routeId], `/cases/${row.caseId}/route`,
    { reportId: row.reportId, projectId, routeId, evaluationVersion: row.evaluationVersion }, row.etag, key)
  if (data?.caseId !== row.caseId || data.state !== 'ROUTED' || !data.version) throw new Error('Chưa xác minh được kết quả điều phối. Dùng lại yêu cầu trước khi gửi lựa chọn khác.')
}

export async function requestRoutingSupplement(row: RoutingCase, reasonCode: string, message: string, key: string) {
  const code = reasonCode.trim()
  const msg = message.trim()
  if (!code || code.length > 100 || !msg || msg.length > 1000) {
    throw new Error('Nhập mã lý do (1–100 ký tự) và nội dung công khai (1–1000 ký tự) cho người phản ánh.')
  }
  const data = await submit(RoleCode.SUPERVISOR, [row.caseId, row.reportId], `/cases/${row.caseId}/supplement-requests`,
    { reportId: row.reportId, reasonCode: code, message: msg }, row.etag, key)
  if (data?.reportId !== row.reportId || !uuid(data.requestId) || data.state !== 'WAITING_REPORTER' || !data.version) {
    throw new Error('Chưa xác minh được yêu cầu bổ sung. Dùng lại yêu cầu trước khi đổi nội dung.')
  }
}

export async function concludeOperationalCase(row: VerificationCase, reason: string, key: string) {
  const outcome = row.suggestedOutcome
  const defectIds = outcome === 'CONFIRMED' ? [...new Set(row.defectIds)] : []
  if (!reason.trim() || (outcome !== 'NEEDS_EVIDENCE' && (!row.ready || !row.evidenceIds.length)) ||
    (outcome === 'CONFIRMED' && !defectIds.length)) throw new Error('Hồ sơ thiếu lý do, bằng chứng hoặc lỗi đã xác minh.')
  const data = await submit(RoleCode.PROJECT_MANAGER, [row.caseId, row.projectId], `/cases/${row.caseId}/conclusions`,
    { outcome, reason: reason.trim(), defectIds, evidenceIds: [...new Set(row.evidenceIds)] }, row.etag, key)
  if (data?.id !== row.caseId || !data.version || !['CONCLUDED', 'AWAITING_EVIDENCE'].includes(data.status ?? '')) {
    throw new Error('Chưa xác minh được kết luận. Dùng lại yêu cầu trước khi đổi nội dung.')
  }
}

export async function decideVerificationSource(row: VerificationCase, point: VerificationPoint, routeId: string, worklist: CaseDefectWorklist,
  input: { action: 'LINK' | 'CREATE' | 'SPLIT'; targetDefectId: string | null; classification?: { defectTypeCode: string; severity: string }; reason: string },
  key: string) {
  if (!row.reports.some(report => report.points.includes(point)) || !point.resultId || !point.evidenceRefs.length ||
    !input.reason.trim() || worklist.projectId !== row.projectId || worklist.routeId !== routeId || row.routeId && row.routeId !== routeId) {
    throw new Error('Chưa có bằng chứng FIELD đã xác minh tại điểm và tuyến đã chọn.')
  }
  const alreadyLinked = point.defectIds.length > 0 || worklist.items.some(item => item.sourceIds.includes(point.pointId))
  const target = worklist.items.find(item => item.defectId === input.targetDefectId && !item.sourceIds.includes(point.pointId))
  const typeCode = input.classification?.defectTypeCode?.trim().toUpperCase()
  if (input.action === 'LINK' ? alreadyLinked || !target : !typeCode || typeCode === 'REPAIR_PATCH' ||
    !['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(input.classification?.severity ?? '') ||
    (input.action === 'SPLIT') !== alreadyLinked) throw new Error('Hành động hoặc phân loại chưa hợp lệ cho nguồn này (không dùng REPAIR_PATCH cho lỗi mới).')
  const payload = {
    ...input,
    targetDefectId: input.action === 'LINK' ? input.targetDefectId : null,
    reason: input.reason.trim(),
    sourceIds: [point.pointId],
    evidenceFileIds: [...new Set(point.evidenceRefs.map(ref => ref.fileId))],
  }
  const data = await submit(RoleCode.PROJECT_MANAGER, [row.projectId, routeId, point.pointId], `/projects/${row.projectId}/routes/${routeId}/source-decisions`,
    payload, worklist.etag, key)
  const report = row.reports.find(report => report.points.includes(point))
  if (!uuid(data?.defectId) || !data.version || !Array.isArray(data.affectedReportIds) || !data.affectedReportIds.every(uuid) ||
    !report || !data.affectedReportIds.includes(report.reportId)) throw new Error('Chưa xác minh được thay đổi nguồn. Dùng lại yêu cầu trước khi đổi nội dung.')
  return data
}
