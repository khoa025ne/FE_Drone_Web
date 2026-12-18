const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Hiển thị mã nghiệp vụ 5 ký tự (taskCode, missionCode, defectCode, resultCode, packageCode, caseCode, reportCode).
 * Không bao giờ cắt UUID để giả lập mã hiển thị; null/vắng trả fallback an toàn.
 */
export function formatDisplayCode(code?: string | null, fallback = 'Chưa có mã'): string {
  if (typeof code !== 'string') return fallback
  const trimmed = code.trim()
  if (!trimmed || UUID_PATTERN.test(trimmed)) return fallback
  return trimmed
}

/**
 * Kiểm tra loại hư hỏng có được phép gán mới (CREATE/SPLIT/CONFIRM) hay không.
 * Theo contract BE cố định 6 loại, REPAIR_PATCH chỉ giữ cho lịch sử/vết vá hiện hữu, không gán mới.
 */
export function isAssignableDefectTypeCode(code?: string | null): boolean {
  if (typeof code !== 'string') return false
  const normalized = code.trim().toUpperCase()
  return Boolean(normalized) && normalized !== 'REPAIR_PATCH'
}

export interface NormalizedProblemDetails {
  status?: number
  code?: string
  correlationId?: string
  message: string
  requiresReauth: boolean
  isForbidden: boolean
  isConflict: boolean
  isPreconditionFailed: boolean
  isValidation: boolean
  isServiceUnavailable: boolean
}

export function extractProblemDetails(err: unknown, fallbackMessage = 'Không thể hoàn tất yêu cầu.'): NormalizedProblemDetails {
  const anyErr = err as {
    response?: { status?: number; data?: { code?: string; title?: string; detail?: string; message?: string; correlationId?: string } }
    message?: string
  } | null
  const status = anyErr?.response?.status
  const data = anyErr?.response?.data
  const code = typeof data?.code === 'string' && data.code.trim() ? data.code.trim() : undefined
  const correlationId = typeof data?.correlationId === 'string' && data.correlationId.trim() ? data.correlationId.trim() : undefined
  const message =
    (typeof data?.detail === 'string' && data.detail.trim()) ||
    (typeof data?.message === 'string' && data.message.trim()) ||
    (typeof data?.title === 'string' && data.title.trim()) ||
    (typeof anyErr?.message === 'string' && anyErr.message.trim()) ||
    fallbackMessage

  return {
    status,
    code,
    correlationId,
    message,
    requiresReauth: status === 401,
    isForbidden: status === 403,
    isConflict: status === 409,
    isPreconditionFailed: status === 412 || status === 428,
    isValidation: status === 400 || status === 422,
    isServiceUnavailable: status === 503,
  }
}
