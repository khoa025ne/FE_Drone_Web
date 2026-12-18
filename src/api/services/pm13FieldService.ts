import { apiClient } from '../client'
import { verifiedVersionEtag } from '../versionEtag'
import { RoleCode } from '../../types/enums'
import { useAuthStore } from '../../store/authStore'
import { compareVerificationTargets, isOperationalId, sameId, type EvidenceRef, type VerificationTarget } from './pm13FieldDomain'
import { operationalProjectPath, type OperationalMeasurements } from './pm13OperationsService'

export interface OperationalTiming {
  dueAt?: string | null
  finishedAt?: string | null
  receivedAt?: string | null
  workLate?: boolean | null
  syncLate?: boolean | null
  lateReason?: string | null
}

export interface OperationalIncident {
  incidentId: string
  state: string
  reason: string
  rejectionCode?: string
  beforeLockProven: boolean
  decision?: string | null
  actions: string[]
  conditionEvidence: EvidenceRef[]
  version: string
  defectId?: string | null
  history?: { at: string; state: string }[]
}

export interface CrewTaskDetail {
  taskId: string
  taskCode?: string | null
  projectId: string
  routeId: string
  kind: string
  state: string
  version: string
  endsAt?: string
  assignedAt?: string | null
  crewId?: string | null
  revisionId?: string | null
  transferCount?: number
  actions: string[]
  overdue?: boolean
  timing?: OperationalTiming
  pendingCount?: number
  heldByTaskId?: string | null
  heldByTaskCode?: string | null
  packageId?: string | null
  history?: OperationalTiming[]
  defects?: { defectId: string; code: string; severity?: string; point?: { latitude: number; longitude: number } | null }[]
  verificationTargets?: VerificationTarget[]
  incidents?: OperationalIncident[]
}

export interface MeasurementWorkItem {
  defectId: string
  defectCode?: string | null
  code?: string
  state: string
  canAssignMeasurement?: boolean
  measurementBlockReason?: string | null
  point?: { latitude: number; longitude: number } | null
}

export interface ResultDetail {
  resultId: string
  resultCode?: string | null
  point?: { latitude: number; longitude: number } | null
  taskId: string
  defectId?: string | null
  kind: string
  state: string
  version: string
  revisionId?: string | null
  severity?: string | null
  canReview: boolean
  timing?: OperationalTiming
  measurements?: OperationalMeasurements | null
  evidenceRefs?: EvidenceRef[]
  before?: { fileId: string }[]
  after?: { fileId: string }[]
}

export interface OperationalPolicy {
  projectId: string
  ready: boolean
  headRevisionId?: string | null
  latestDraftId?: string | null
  missingCodes?: string[]
  editLocked?: boolean
  lockReason?: string | null
  current?: PolicyRevision | null
}

export interface PolicyRule {
  code: string
  mode: string
  maxOpeningMmExclusive?: string
  maxLengthMm?: number
  maxWidthMm?: number
  maxDepthMm?: number
  maxVolumeM3?: string
  checkIds?: string[]
  methodRef?: string
}
export interface PolicyContent {
  rules: PolicyRule[]
  methods: { ref: string; text: string }[]
  validUntil: string | null
}
export interface PolicyRevision extends PolicyContent {
  revisionId: string
  revisionNo: number
  effectiveAt: string
}

export type Versioned<T> = { data: T; etag: string | null }

export function requireOperationalRole(role: RoleCode) {
  if (useAuthStore.getState().user?.role !== role) throw new Error('Bạn không có quyền thực hiện thao tác này.')
}

export function versionToken(version: string): string {
  const etag = operationalEtag('"' + version + '"', version)
  if (!etag) throw new Error('Thiếu phiên bản của hồ sơ. Hãy tải lại.')
  return etag
}

export function operationalEtag(header: unknown, version: unknown): string | null {
  const etag = verifiedVersionEtag(header, version)
  return etag === header ? etag : null
}

export function taskPath(projectId: string, taskId?: string) {
  if (taskId != null && !isOperationalId(taskId)) throw new Error('Nhiệm vụ trong liên kết không hợp lệ.')
  return operationalProjectPath(projectId) + '/crew-tasks' + (taskId ? '/' + taskId : '')
}

export async function postOperational<T>(path: string, data: object, key: string, etag?: string | null): Promise<T> {
  if (!isOperationalId(key)) throw new Error('Yêu cầu chưa có định danh hợp lệ.')
  if (etag === null) throw new Error('Phiên bản hồ sơ chưa được xác minh. Hãy tải lại.')
  const response = await apiClient.post<T>(path, data, { headers: {
    'Idempotency-Key': key,
    ...(etag ? { 'If-Match': etag } : {}),
  } })
  return response.data
}

type DraftInput =
  | { kind: 'FIELD'; routeId: string; endsAt: string; defectIds: []; verificationTargets: VerificationTarget[] }
  | { kind: 'MEASURE'; routeId: string; endsAt: string; defectIds: string[]; verificationTargets: [] }

export const pm13Field = {
  async task(projectId: string, taskId: string, signal?: AbortSignal): Promise<Versioned<CrewTaskDetail>> {
    const { data, headers } = await apiClient.get<CrewTaskDetail>(taskPath(projectId, taskId), { signal })
    if (!sameId(data?.taskId, taskId) || !sameId(data?.projectId, projectId) ||
        !isOperationalId(data.routeId) || !Array.isArray(data.actions)) {
      throw new Error('Chi tiết nhiệm vụ không khớp dự án đã chọn.')
    }
    return { data, etag: operationalEtag(headers.etag, data.version) }
  },

  async crewTasks(projectId: string, routeId: string, signal?: AbortSignal) {
    if (!isOperationalId(routeId)) throw new Error('Chưa xác định tuyến.')
    const { data } = await apiClient.get<{ items: CrewTaskDetail[]; heldByTaskId?: string | null }>(taskPath(projectId), { params: { routeId }, signal })
    if (!Array.isArray(data?.items) || (data.heldByTaskId != null && !isOperationalId(data.heldByTaskId)) ||
        data.items.some(item => !sameId(item?.projectId, projectId) || !sameId(item?.routeId, routeId) || !isOperationalId(item?.taskId))) {
      throw new Error('Danh sách khóa tuyến chưa đọc được.')
    }
    return data
  },

  async draft(projectId: string, input: DraftInput, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    if (!isOperationalId(input.routeId) || !Number.isFinite(Date.parse(input.endsAt)) ||
        (input.kind === 'FIELD' ? compareVerificationTargets(input.verificationTargets, input.verificationTargets).length > 0 :
          !input.defectIds.length || input.defectIds.some(id => !isOperationalId(id)) || new Set(input.defectIds.map(id => id.toLowerCase())).size !== input.defectIds.length)) {
      throw new Error('Phạm vi nháp hoặc thời hạn chưa hợp lệ.')
    }
    const receipt = await postOperational<{ taskId: string; state: string; version: string }>(taskPath(projectId), input, key)
    if (!isOperationalId(receipt?.taskId) || receipt.state !== 'DRAFT' || !receipt.version) {
      throw new Error('Chưa xác minh được phiếu tạo nháp.')
    }
    return receipt
  },

  async assign(projectId: string, view: Versioned<CrewTaskDetail>, intent: {
    crewId: string; revisionId: string; routeId: string; heldByTaskId?: string | null; verificationTargets?: VerificationTarget[]
  }, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const t = view.data
    if (!sameId(t.projectId, projectId) || !sameId(t.routeId, intent.routeId) ||
        !isOperationalId(intent.crewId) || !isOperationalId(intent.revisionId) ||
        t.state !== 'DRAFT' || !['FIELD', 'MEASURE'].includes(t.kind) || !t.actions.includes('ASSIGN') ||
        [t.heldByTaskId, intent.heldByTaskId].some(id => id != null && !sameId(id, t.taskId)) ||
        (t.kind === 'FIELD' && compareVerificationTargets(intent.verificationTargets ?? [], t.verificationTargets).length > 0)) {
      throw new Error('Nháp, điểm nguồn hoặc quyền giao đã thay đổi. Hãy kiểm tra lại.')
    }
    const receipt = await postOperational<CrewTaskDetail>(taskPath(projectId, t.taskId) + '/assign',
      { crewId: intent.crewId, expectedRevisionId: intent.revisionId }, key, view.etag)
    if (!sameId(receipt?.taskId, t.taskId) || !sameId(receipt?.projectId, projectId) || !sameId(receipt?.routeId, t.routeId) ||
        !sameId(receipt?.crewId, intent.crewId) || !sameId(receipt?.revisionId, intent.revisionId) || receipt.state !== 'OFFERED') {
      throw new Error('Biên nhận giao không khớp nhiệm vụ hoặc chưa ở trạng thái OFFERED. Hãy đọc lại trước khi thử lại.')
    }
    return receipt
  },

  async reassign(projectId: string, view: Versioned<CrewTaskDetail>, newCrewId: string, contactConfirmed: boolean, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const t = view.data
    if (!sameId(t.projectId, projectId) || !t.actions.includes('REASSIGN') || t.transferCount !== 0 ||
        !['OFFERED', 'AWAITING_REPLACEMENT'].includes(t.state) || !contactConfirmed || !isOperationalId(newCrewId) || sameId(newCrewId, t.crewId)) {
      throw new Error('Chưa đủ điều kiện chuyển đội hoặc chưa xác nhận đã liên hệ.')
    }
    const receipt = await postOperational<CrewTaskDetail>(taskPath(projectId, t.taskId) + '/reassign', { newCrewId, contactConfirmed }, key, view.etag)
    if (!sameId(receipt?.taskId, t.taskId) || !sameId(receipt?.projectId, projectId) || !sameId(receipt?.routeId, t.routeId) ||
        !sameId(receipt?.crewId, newCrewId) || !sameId(receipt.revisionId, t.revisionId) || receipt.transferCount !== 1) {
      throw new Error('Biên nhận chuyển đội chưa khớp nhiệm vụ. Hãy đọc lại.')
    }
    return receipt
  },

  async adjustDeadline(projectId: string, view: Versioned<CrewTaskDetail>, endsAt: string, reason: string, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const t = view.data
    if (!sameId(t.projectId, projectId) || t.kind === 'NORMAL' || !t.actions.includes('ADJUST_DEADLINE') ||
        !['OFFERED', 'AWAITING_REPLACEMENT'].includes(t.state) || t.overdue !== true ||
        !reason.trim() || !Number.isFinite(Date.parse(endsAt))) throw new Error('Chưa đủ điều kiện điều chỉnh hạn.')
    const receipt = await postOperational<{ taskId: string; endsAt: string; revisionId: string; transferCount: number; routeReleased: boolean }>(
      taskPath(projectId, t.taskId) + '/deadline', { endsAt, reason: reason.trim() }, key, view.etag)
    if (!sameId(receipt?.taskId, t.taskId) || !sameId(receipt?.revisionId, t.revisionId) ||
        Date.parse(receipt?.endsAt) !== Date.parse(endsAt) || receipt.transferCount !== t.transferCount || receipt.routeReleased !== false) {
      throw new Error('Biên nhận điều chỉnh hạn chưa khớp nhiệm vụ. Hãy đọc lại.')
    }
    return receipt
  },

  async incident(projectId: string, taskId: string, incident: OperationalIncident, reason: string, key: string,
    decision?: 'CONDITION_REPAIRED' | 'NEEDS_NORMAL', severity?: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const action = decision ? 'CONCLUDE' : 'REQUEST_VERIFICATION'
    if (!isOperationalId(incident.incidentId) || !incident.actions.includes(action) || reason.trim().length < 1 || reason.trim().length > 500 ||
        (decision === 'NEEDS_NORMAL' && !incident.defectId && !severity)) {
      throw new Error('Kiểm tra căn cứ, lý do và mức độ trước khi xử lý sự cố.')
    }
    const receipt = await postOperational<OperationalIncident>(
      taskPath(projectId, taskId) + '/incidents/' + incident.incidentId + (decision ? '/conclude' : '/request-verification'),
      { reason: reason.trim(), ...(decision ? { decision } : {}), ...(severity ? { severity } : {}) }, key, versionToken(incident.version))
    if (!sameId(receipt?.incidentId, incident.incidentId) || receipt.state !== (decision ? 'CONCLUDED' : 'VERIFY_REQUIRED') ||
        (decision && receipt.decision !== decision)) throw new Error('Biên nhận sự cố chưa khớp. Hãy đọc lại nhiệm vụ.')
    return receipt
  },

  async results(projectId: string, taskId: string, cursor?: string, signal?: AbortSignal) {
    if (!isOperationalId(taskId)) throw new Error('Thiếu nhiệm vụ nguồn.')
    const { data } = await apiClient.get<{ items: ResultDetail[]; nextCursor: string | null }>(operationalProjectPath(projectId) + '/results', {
      params: { taskId, cursor }, signal,
    })
    if (!Array.isArray(data?.items) || data.items.some(item => !sameId(item?.taskId, taskId) || !isOperationalId(item.resultId)) ||
        (data.nextCursor && (typeof data.nextCursor !== 'string' || data.nextCursor === cursor))) {
      throw new Error('Kết quả không khớp nhiệm vụ đã chọn.')
    }
    return data
  },

  async review(projectId: string, result: ResultDetail, input: { decision: 'ACCEPT' | 'VERIFY_AGAIN' | 'TO_NORMAL'; reason: string; severity?: string }, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    if (!isOperationalId(result.resultId) || result.canReview !== true || result.state !== 'PENDING_PM' ||
        (input.decision === 'TO_NORMAL' && result.kind !== 'FAST_TRACK') ||
        (input.decision === 'ACCEPT' && !isOperationalId(result.defectId) && !input.severity) || !input.reason.trim()) {
      throw new Error('Kết quả hoặc lý do chưa đủ điều kiện hậu kiểm.')
    }
    const receipt = await postOperational<{ resultId: string; state: string; sourceResultId?: string; pointId?: string }>(
      operationalProjectPath(projectId) + '/results/' + result.resultId + '/review',
      { ...input, reason: input.reason.trim() }, key, versionToken(result.version))
    const state = { ACCEPT: 'ACCEPTED', VERIFY_AGAIN: 'VERIFICATION_REQUIRED', TO_NORMAL: 'TO_NORMAL' }[input.decision]
    if (!sameId(receipt?.resultId, result.resultId) || receipt.state !== state ||
      (input.decision === 'VERIFY_AGAIN' && (!sameId(receipt?.sourceResultId, result.resultId) || !isOperationalId(receipt?.pointId)))) {
      throw new Error('Biên nhận hậu kiểm không khớp nguồn. Hãy đọc lại kết quả.')
    }
    return receipt
  },

  async worklist(projectId: string, routeId: string, cursor?: string, signal?: AbortSignal) {
    if (!isOperationalId(routeId)) throw new Error('Chưa xác định tuyến.')
    const { data } = await apiClient.get<{ items: MeasurementWorkItem[]; nextCursor: string | null }>(
      operationalProjectPath(projectId) + '/defects/worklist', { params: { routeId, cursor }, signal })
    if (!Array.isArray(data?.items) || data.items.some(item => !isOperationalId(item?.defectId))) {
      throw new Error('Danh sách lỗi trong tuyến không hợp lệ.')
    }
    return data
  },

  async policy(projectId: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<OperationalPolicy>(operationalProjectPath(projectId) + '/fast-track-policies/current', { signal })
    if (!sameId(data?.projectId, projectId) || typeof data.ready !== 'boolean') {
      throw new Error('Chính sách không khớp dự án đã chọn.')
    }
    return data
  },

  async policyRevision(projectId: string, revisionId: string, signal?: AbortSignal) {
    if (!isOperationalId(revisionId)) throw new Error('Thiếu phiên bản chính sách đã gắn.')
    const { data } = await apiClient.get<PolicyRevision>(
      operationalProjectPath(projectId) + '/fast-track-policies/revisions/' + revisionId, { signal })
    if (!sameId(data?.revisionId, revisionId) || !Array.isArray(data.rules) || !Array.isArray(data.methods)) {
      throw new Error('Chính sách không khớp phiên bản đã gắn.')
    }
    return data
  },
}

export interface TaskScopeIssue {
  section?: string | null
  field?: string | null
  reason?: string | null
  defectId?: string | null
}

/**
 * Parse BE 409 task_scope_changed response (W20 assign) without discarding draft selection.
 */
export function extractTaskScopeChangedIssues(error: unknown): { code: 'task_scope_changed'; issues: TaskScopeIssue[] } | null {
  const res = (error as { response?: { status?: number; data?: { code?: string; issues?: unknown[] } } } | null)?.response
  if (res?.status !== 409 || res.data?.code !== 'task_scope_changed') return null
  const raw = Array.isArray(res.data.issues) ? res.data.issues : []
  const issues: TaskScopeIssue[] = raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => ({
      section: typeof entry.section === 'string' ? entry.section : null,
      field: typeof entry.field === 'string' ? entry.field : null,
      reason: typeof entry.reason === 'string' ? entry.reason : null,
      defectId: typeof entry.defectId === 'string' ? entry.defectId : null,
    }))
  return { code: 'task_scope_changed', issues }
}
