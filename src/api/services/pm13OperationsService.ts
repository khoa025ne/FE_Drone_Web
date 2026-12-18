import { apiClient } from '../client'
import { isOperationalId, operationalEvidenceUrl, sameId, type EvidenceRef } from './pm13FieldDomain'

export interface OperationsPage<T> {
  items: T[]
  nextCursor: string | null
  asOf?: string
}

interface OperationsFilters {
  cursor?: string
  search?: string
  limit?: number
  routeId?: string
  kind?: string
}

interface OperationalRow { projectId: string; routeId: string; state: string; kind: string }

export interface OperationsTask extends OperationalRow {
  taskId: string
  taskCode?: string | null
  crewName?: string | null
  dueAt?: string | null
  round?: number | null
  packageId?: string | null
  priority?: string | null
}

export interface OperationalMeasurements {
  lengthMm?: number | null
  widthMm?: number | null
  depthMm?: number | null
  volumeM3?: string | null
}

export interface OperationsResult extends OperationalRow {
  resultId: string
  resultCode?: string | null
  taskId: string
  defectId?: string | null
  crewName?: string | null
  receivedAt?: string | null
  canReview: boolean
  revisionId?: string | null
  measurements?: OperationalMeasurements | null
  evidenceRefs?: EvidenceRef[]
  before?: EvidenceRef[]
  after?: EvidenceRef[]
}

export interface OperationsPackage extends OperationalRow {
  packageId: string
  packageCode?: string | null
  planRevisionId: string
  revision?: number
  submittedAt?: string | null
  taskId?: string | null
  round?: number | null
  waitingFor?: string | null
  defectIds?: string[]
  caseIds?: string[]
}

export function operationalProjectPath(projectId: string) {
  if (!isOperationalId(projectId)) throw new Error('Dự án trong liên kết không hợp lệ.')
  return '/projects/' + projectId
}

async function readPage<T extends OperationalRow>(projectId: string, resource: string, idOf: (row: T) => string,
  filters: OperationsFilters, signal?: AbortSignal): Promise<OperationsPage<T>> {
  const params = { ...filters, search: filters.search?.trim() || undefined }
  const { data } = await apiClient.get<OperationsPage<T>>(operationalProjectPath(projectId) + '/operations/' + resource, { params, signal })
  if (!data || !Array.isArray(data.items) ||
      (data.nextCursor != null && (typeof data.nextCursor !== 'string' || !data.nextCursor || data.nextCursor === filters.cursor)) ||
      data.items.some(item => !sameId(item?.projectId, projectId) || !isOperationalId(idOf(item)))) {
    throw new Error('Danh sách trả về không khớp phạm vi dự án hoặc trang đã đọc.')
  }
  return { ...data, nextCursor: data.nextCursor ?? null }
}

export type OperationsPackageQueue =
  | 'pendingApproval'
  | 'newPlans'
  | 'resubmittedPlans'
  | 'pendingAcceptance'

export const pm13Operations = {
  tasks(projectId: string, filters: OperationsFilters & { state?: string; crewId?: string; priority?: string }, signal?: AbortSignal) {
    return readPage<OperationsTask>(projectId, 'tasks', row => row.taskId, filters, signal)
  },
  results(projectId: string, filters: OperationsFilters & { taskId?: string; defectId?: string; canReview?: boolean }, signal?: AbortSignal) {
    return readPage<OperationsResult>(projectId, 'results', row => row.resultId, filters, signal)
  },
  packages(
    projectId: string,
    filters: OperationsFilters & {
      state?: string
      caseId?: string
      defectId?: string
      queue?: OperationsPackageQueue
      sort?: string
    },
    signal?: AbortSignal,
  ) {
    return readPage<OperationsPackage>(projectId, 'packages', row => row.packageId, filters, signal)
  },
}

export async function loadOperationalEvidence(projectId: string, ref: EvidenceRef, thumbnail: boolean, signal?: AbortSignal) {
  if (!isOperationalId(ref.fileId) || !isOperationalId(ref.sourceId)) throw new Error('Thiếu định danh nguồn ảnh.')
  const evidencePath = operationalProjectPath(projectId) + '/evidence/' + ref.fileId
  const { data } = await apiClient.get<{ contentUrl: string }>(evidencePath, { params: { sourceId: ref.sourceId }, signal })
  const base = new URL(apiClient.defaults.baseURL || '/api/v1', window.location.origin)
  const url = operationalEvidenceUrl(data?.contentUrl, base.href, '/api/v1' + evidencePath + '/content', ref.sourceId, thumbnail)
  const response = await apiClient.get<Blob>(url, { responseType: 'blob', signal })
  const blob = response.data
  if (!(blob instanceof Blob) || !blob.size || (thumbnail ? blob.type !== 'image/webp' : !blob.type.startsWith('image/'))) {
    throw new Error('Nội dung ảnh không đúng định dạng.')
  }
  return blob
}
