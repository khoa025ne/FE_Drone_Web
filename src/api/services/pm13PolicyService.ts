import { apiClient } from '../client'
import { RoleCode } from '../../types/enums'
import { defectTypeCatalog } from './defectTypeCatalog'
import { isOperationalId, sameId } from './pm13FieldDomain'
import { operationalEtag, postOperational, requireOperationalRole, type OperationalPolicy, type PolicyContent, type Versioned } from './pm13FieldService'
import { operationalProjectPath } from './pm13OperationsService'

const codes = ['ALLIGATOR_CRACK', 'LONGITUDINAL_CRACK', 'OBLIQUE_CRACK', 'POTHOLE', 'REPAIR_PATCH', 'TRANSVERSE_CRACK']
export const policyModes = {
  NORMAL_ONLY: 'Sửa thông thường',
  OBSERVE: 'Chỉ quan sát',
  CONDITIONAL: 'Sửa nhanh có điều kiện',
} as const

export interface PolicyDraft extends PolicyContent {
  draftId: string
  baseRevisionId: string | null
  version: string
}

function path(projectId: string, draftId?: string) {
  if (draftId != null && !isOperationalId(draftId)) throw new Error('Mã nháp chính sách không hợp lệ.')
  return operationalProjectPath(projectId) + '/fast-track-policies/drafts' + (draftId ? '/' + draftId : '')
}

export function policyValidation(content: PolicyContent) {
  const issues: Record<string, string> = {}
  if (content.rules.length !== codes.length || codes.some(code => content.rules.filter(row => row.code === code).length !== 1)) {
    issues.rules = 'Cần đúng sáu mã lỗi từ danh mục.'
  }
  const refs = content.methods.map(method => method.ref.trim())
  if (refs.some(ref => !ref.trim()) || new Set(refs).size !== refs.length || content.methods.some(method => !method.text.trim())) {
    issues.methods = 'Mỗi phương pháp cần mã riêng và mô tả.'
  }
  const integer = (n?: number) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1
  const decimal = (value: string | undefined, scale: number) =>
    typeof value === 'string' && new RegExp('^\\d+(?:\\.\\d{1,' + scale + '})?$').test(value) && Number(value) > 0
  for (const rule of content.rules) {
    if (!Object.prototype.hasOwnProperty.call(policyModes, rule.mode)) issues[rule.code] = 'Chọn nhóm xử lý.'
    if (rule.mode !== 'CONDITIONAL') continue
    if (!rule.methodRef || !refs.includes(rule.methodRef) || !rule.checkIds?.length ||
      rule.checkIds.some(id => !id.trim()) || new Set(rule.checkIds).size !== rule.checkIds.length) {
      issues[rule.code] = 'Chọn phương pháp và các mục kiểm tra hợp lệ.'
    } else if (rule.code === 'POTHOLE'
      ? !integer(rule.maxLengthMm) || !integer(rule.maxWidthMm) || !integer(rule.maxDepthMm) || !decimal(rule.maxVolumeM3, 9)
      : !decimal(rule.maxOpeningMmExclusive, 4)) {
      issues[rule.code] = 'Kiểm tra ngưỡng kích thước theo đơn vị trên biểu mẫu.'
    }
  }
  if (content.validUntil && !Number.isFinite(Date.parse(content.validUntil))) issues.validUntil = 'Thời điểm hết hiệu lực không hợp lệ.'
  return issues
}

export const pm13Policy = {
  async catalog(signal?: AbortSignal) {
    const data = await defectTypeCatalog.read(signal)
    if (data.length !== codes.length || !codes.every(code => data.some(row => row.code === code && row.name.trim()))) {
      throw new Error('Danh mục sáu mã lỗi chưa khớp (catalog_mismatch).')
    }
    return data
  },

  async draft(projectId: string, draftId: string, signal?: AbortSignal): Promise<Versioned<PolicyDraft>> {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const { data, headers } = await apiClient.get<PolicyDraft>(path(projectId, draftId), { signal })
    if (!sameId(data?.draftId, draftId) || (data.baseRevisionId !== null && !isOperationalId(data.baseRevisionId)) ||
      !Array.isArray(data.rules) || !Array.isArray(data.methods)) throw new Error('Nháp trả về sai định danh hoặc thiếu quy tắc.')
    return { data, etag: operationalEtag(headers.etag, data.version) }
  },

  async save(projectId: string, current: OperationalPolicy, content: PolicyContent, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const baseRevisionId = current.headRevisionId
    if (!sameId(current.projectId, projectId) || current.editLocked !== false ||
      (baseRevisionId !== null && !isOperationalId(baseRevisionId)) || Object.keys(policyValidation(content)).length) {
      throw new Error('Kiểm tra dữ liệu nháp và phiên bản nền trước khi lưu.')
    }
    const receipt = await postOperational<{ draftId: string; version: string }>(path(projectId), { baseRevisionId, ...content }, key)
    if (!isOperationalId(receipt?.draftId) || typeof receipt.version !== 'string' || !receipt.version) {
      throw new Error('Cần đọc lại chính sách để đối chiếu định danh nháp.')
    }
    return receipt
  },

  async publish(projectId: string, current: OperationalPolicy, draft: Versioned<PolicyDraft>, reason: string, key: string) {
    requireOperationalRole(RoleCode.PROJECT_MANAGER)
    const { draftId, baseRevisionId } = draft.data
    if (!sameId(current.projectId, projectId) || current.editLocked !== false || !sameId(current.latestDraftId, draftId) ||
      !(baseRevisionId === null ? current.headRevisionId === null : sameId(baseRevisionId, current.headRevisionId)) ||
      !reason.trim() || Object.keys(policyValidation(draft.data)).length) throw new Error('Kiểm tra nháp, nền và lý do trước khi phát hành.')
    const receipt = await postOperational<{ revisionId: string; revisionNo: number; version: string }>(
      path(projectId, draftId) + '/publish', { baseRevisionId, reason: reason.trim() }, key, draft.etag)
    if (!isOperationalId(receipt?.revisionId) || !Number.isInteger(receipt.revisionNo) || !receipt.version) {
      throw new Error('Cần đọc lại chỉ mục phiên bản để đối chiếu phát hành.')
    }
    return receipt
  },
}
