import { apiClient } from '../client'
import { RoleCode } from '../../types/enums'
import { isOperationalId, sameId, type EvidenceRef } from './pm13FieldDomain'
import { operationalEtag, pm13Field, postOperational, requireOperationalRole, versionToken, type CrewTaskDetail, type OperationalTiming, type Versioned } from './pm13FieldService'
import { operationalProjectPath } from './pm13OperationsService'

export interface PlanLine { defectId: string; method: string; feasible: boolean; checkIds: string[] }
export interface PackagePlan {
  packageId: string
  packageCode?: string | null
  routeId: string
  planRevisionId: string
  state: string
  version: string
  kind: 'NORMAL' | 'FAST_TRACK_ONLY'
  items: PlanLine[]
  fastTrackResultIds: string[]
  fastTrackSummary?: { resultId: string; resultCode?: string; defectId?: string | null; state: string; evidenceRefs?: EvidenceRef[] }[]
  comments?: { planRevisionId: string; defectId: string; reason: string }[]
  defects?: { defectId: string; defectCode?: string | null; code?: string; severity?: string }[]
  caseIds?: string[]
  canConfirm?: boolean
  closedAt?: string | null
}
export interface AttemptRow {
  defectId: string
  attemptId?: string | null
  beforeFileIds?: string[]
  afterFileIds?: string[]
  version?: string | null
  round: number
  state: string
  canReview: boolean
  inherited: boolean
  reason?: string | null
  gpsStatus?: string | null
  distanceM?: number | null
  evidenceRefs?: EvidenceRef[]
  timing?: OperationalTiming | null
}
export interface PackageExecution {
  packageId: string
  taskId: string
  planRevisionId: string
  version: string
  state: string
  round: number
  canConfirm: boolean
  normalReviewReady: boolean
  submittedCount: number
  total: number
  acceptedCount: number
  currentRoundRequiredCount: number
  currentRoundReceivedCount: number
  nextEndsAt?: string | null
  timing?: OperationalTiming | null
  rows: AttemptRow[]
  history?: AttemptRow[]
  rounds?: { round: number; dueAt: string; nextDueAt?: string | null; submittedAt?: string | null }[]
}
export interface PlanSubmission { routeId: string; items: PlanLine[]; fastTrackResultIds: string[]; previousRevisionId?: string | null }
export interface PlanDecision { defectId: string; decision: 'PASS' | 'RETURN'; reason: string | null }
export type AttemptDecision = 'ACCEPT' | 'REWORK' | 'VERIFY_AGAIN'

function path(projectId: string, packageId?: string) {
  if (packageId !== undefined && !isOperationalId(packageId)) throw new Error('Mã định danh đợt sửa chữa không hợp lệ.')
  return operationalProjectPath(projectId) + '/repair-packages' + (packageId ? '/' + packageId : '')
}

function uniqueIds(ids: readonly string[]) {
  return ids.every(isOperationalId) && new Set(ids.map(id => id.toLowerCase())).size === ids.length
}

function validPlan(plan: PackagePlan | undefined, packageId: string): plan is PackagePlan {
  return !!plan && sameId(plan.packageId, packageId) && isOperationalId(plan.routeId) && isOperationalId(plan.planRevisionId) &&
    Array.isArray(plan.items) && uniqueIds(plan.items.map(line => line?.defectId)) &&
    Array.isArray(plan.fastTrackResultIds) && uniqueIds(plan.fastTrackResultIds) &&
    (plan.kind === 'NORMAL' ? plan.items.length > 0 : plan.kind === 'FAST_TRACK_ONLY' && plan.items.length === 0 && plan.fastTrackResultIds.length > 0)
}

export function finalConfirmation(plan: Versioned<PackagePlan>, execution?: Versioned<PackageExecution>) {
  const planRevisionId = plan.data.planRevisionId
  if (plan.data.kind === 'FAST_TRACK_ONLY' && plan.data.canConfirm === true &&
      ['SUBMITTED', 'DISPATCHED'].includes(plan.data.state) && plan.etag) {
    return { input: { planRevisionId }, etag: plan.etag }
  }
  if (plan.data.kind === 'NORMAL' && execution?.data.canConfirm === true && execution.data.state === 'DISPATCHED' && execution.etag &&
      sameId(execution.data.packageId, plan.data.packageId) && sameId(execution.data.planRevisionId, planRevisionId) &&
      Number.isInteger(execution.data.round) && execution.data.round > 0) {
    return { input: { planRevisionId, round: execution.data.round }, etag: execution.etag }
  }
  return null
}

export const pm13Packages = {
  async plan(projectId: string, packageId: string, signal?: AbortSignal): Promise<Versioned<PackagePlan>> {
    const { data, headers } = await apiClient.get<PackagePlan>(path(projectId, packageId), { signal })
    if (!validPlan(data, packageId)) throw new Error('Hồ sơ đợt sửa chữa không khớp liên kết hoặc loại đợt.')
    return { data, etag: operationalEtag(headers.etag, data.version) }
  },

  async execution(projectId: string, plan: PackagePlan, signal?: AbortSignal): Promise<Versioned<PackageExecution>> {
    if (plan.kind !== 'NORMAL') throw new Error('Đợt sửa chữa chưa có vòng thi công NORMAL.')
    const { data, headers } = await apiClient.get<PackageExecution>(path(projectId, plan.packageId) + '/execution', { signal })
    if (!sameId(data?.packageId, plan.packageId) || !sameId(data?.planRevisionId, plan.planRevisionId) || !isOperationalId(data?.taskId) ||
        !Number.isInteger(data.round) || data.round < 1 || !Array.isArray(data.rows) ||
        !uniqueIds(data.rows.map(row => row?.defectId)) || data.rows.some(row => !plan.items.some(line => sameId(line.defectId, row.defectId)))) {
      throw new Error('Vòng thi công không khớp đợt và phiên bản phương án đã mở.')
    }
    return { data, etag: operationalEtag(headers.etag, data.version) }
  },

  async submit(projectId: string, input: PlanSubmission, key: string, prior?: Versioned<PackagePlan>) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    if (!isOperationalId(input.routeId) || !uniqueIds(input.items.map(line => line.defectId)) || !uniqueIds(input.fastTrackResultIds) ||
        !input.items.length && !input.fastTrackResultIds.length ||
        input.items.some(line => !line.method.trim() || typeof line.feasible !== 'boolean' || !Array.isArray(line.checkIds) ||
          line.checkIds.some(check => !check.trim()) || new Set(line.checkIds).size !== line.checkIds.length) ||
        (prior ? prior.data.state !== 'RETURNED' || !sameId(prior.data.routeId, input.routeId) ||
          !sameId(prior.data.planRevisionId, input.previousRevisionId) : input.previousRevisionId != null)) {
      throw new Error('Kiểm tra toàn bộ phương án, các dòng sửa nhanh và phiên bản trước khi trình.')
    }
    const receipt = await postOperational<PackagePlan>(path(projectId) + '/submissions', input, key)
    if (!isOperationalId(receipt?.packageId) || !validPlan(receipt, receipt.packageId) || !sameId(receipt.routeId, input.routeId) ||
        (prior && !sameId(receipt.packageId, prior.data.packageId)) || receipt.state !== 'SUBMITTED') {
      throw new Error('Biên nhận chưa khớp đợt trình. Hãy đọc lại danh sách.')
    }
    return receipt
  },

  async decide(projectId: string, plan: Versioned<PackagePlan>, items: PlanDecision[], key: string) {
    requireOperationalRole(RoleCode.SUPERVISOR)
    const data = plan.data
    if (data.kind !== 'NORMAL' || data.state !== 'SUBMITTED' || items.length !== data.items.length ||
      !uniqueIds(items.map(item => item.defectId)) || items.some(item => !data.items.some(line => sameId(line.defectId, item.defectId)) ||
        !['PASS', 'RETURN'].includes(item.decision) || (item.decision === 'RETURN' && !item.reason?.trim()))) {
      throw new Error('Mỗi dòng NORMAL cần một kết luận. Dòng trả cần lý do.')
    }
    const receipt = await postOperational<Pick<PackagePlan, 'packageId' | 'planRevisionId' | 'state'>>(path(projectId, data.packageId) + '/decision',
      { planRevisionId: data.planRevisionId, items }, key, plan.etag)
    const expected = items.some(item => item.decision === 'RETURN') ? 'RETURNED' : 'APPROVED'
    if (!sameId(receipt?.packageId, data.packageId) || !sameId(receipt?.planRevisionId, data.planRevisionId) || receipt.state !== expected) {
      throw new Error('Biên nhận chưa khớp quyết định toàn đợt. Hãy tải lại hồ sơ.')
    }
    return receipt
  },

  async dispatch(projectId: string, plan: Versioned<PackagePlan>, intent: {
    crewId: string; expectedRevisionId: string; endsAt: string; heldByTaskId?: string | null
  }, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const data = plan.data
    if (data.kind !== 'NORMAL' || data.state !== 'APPROVED' || !data.items.every(line => line.feasible === true) ||
        !isOperationalId(intent.crewId) || !isOperationalId(intent.expectedRevisionId) || !Number.isFinite(Date.parse(intent.endsAt)) || intent.heldByTaskId != null) {
      throw new Error('Đợt, đội, thời hạn, chính sách hoặc khóa tuyến chưa đủ điều kiện giao.')
    }
    const receipt = await postOperational<CrewTaskDetail>(path(projectId, data.packageId) + '/dispatch', {
      planRevisionId: data.planRevisionId, crewId: intent.crewId, expectedRevisionId: intent.expectedRevisionId, endsAt: intent.endsAt,
    }, key, plan.etag)
    if (!isOperationalId(receipt?.taskId) || !sameId(receipt?.packageId, data.packageId) || !sameId(receipt.projectId, projectId) ||
        !sameId(receipt.routeId, data.routeId) || !sameId(receipt.crewId, intent.crewId) || !sameId(receipt.revisionId, intent.expectedRevisionId)) {
      throw new Error('Biên nhận giao chưa xác minh được nhiệm vụ. Hãy tải lại hồ sơ.')
    }
    return receipt
  },

  async review(projectId: string, execution: PackageExecution, attemptId: string, input: { decision: AttemptDecision; reason?: string; nextEndsAt?: string }, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const attempt = execution.rows.find(row => sameId(row.attemptId, attemptId))
    if (!attempt?.version || attempt.inherited || attempt.canReview !== true || execution.normalReviewReady !== true ||
        attempt.round !== execution.round || !['ACCEPT', 'REWORK', 'VERIFY_AGAIN'].includes(input.decision) ||
        (input.decision !== 'ACCEPT' && !input.reason?.trim()) ||
        (input.nextEndsAt !== undefined && !Number.isFinite(Date.parse(input.nextEndsAt)))) {
      throw new Error('Lượt nộp, kết luận hoặc hạn mới chưa đủ điều kiện hậu kiểm.')
    }
    const receipt = await postOperational<{ attemptId: string; packageId?: string; state: string }>(path(projectId, execution.packageId) + '/attempts/' + attemptId + '/review',
      input, key, versionToken(attempt.version))
    if (!sameId(receipt?.attemptId, attemptId) || (receipt.packageId != null && !sameId(receipt.packageId, execution.packageId))) {
      throw new Error('Biên nhận chưa khớp lượt nộp. Hãy đọc lại vòng thi công.')
    }
    return receipt
  },

  async confirm(projectId: string, plan: Versioned<PackagePlan>, execution: Versioned<PackageExecution> | undefined, key: string) {
    requireOperationalRole(RoleCode.SUPERVISOR)
    const command = finalConfirmation(plan, execution)
    if (!command) throw new Error('Đợt chưa có xác nhận hợp lệ từ phiên bản hiện hành.')
    const receipt = await postOperational<{ packageId: string; state: string; routeReleased: boolean; kind?: string; taskId?: string; round?: number }>(
      path(projectId, plan.data.packageId) + '/final-confirmation', command.input, key, command.etag)
    const fast = plan.data.kind === 'FAST_TRACK_ONLY'
    if (!sameId(receipt?.packageId, plan.data.packageId) || receipt.state !== 'CLOSED' || typeof receipt.routeReleased !== 'boolean' ||
        (fast ? receipt.kind !== 'FAST_TRACK_ONLY' || receipt.routeReleased !== false || receipt.round != null || receipt.taskId != null
          : receipt.round !== execution?.data.round || !sameId(receipt.taskId, execution?.data.taskId))) {
      throw new Error('Biên nhận xác nhận chưa khớp đợt hoặc vòng hiện hành. Hãy đọc lại hồ sơ.')
    }
    return receipt
  },

  async readDispatchedTask(projectId: string, plan: PackagePlan, receipt: CrewTaskDetail) {
    const task = await pm13Field.task(projectId, receipt.taskId)
    if (!sameId(task.data.packageId, plan.packageId) || !sameId(task.data.routeId, plan.routeId) || task.data.kind !== 'NORMAL') {
      throw new Error('Đã nhận biên nhận. Nhiệm vụ đọc lại chưa khớp đợt.')
    }
    return task.data
  },
}
