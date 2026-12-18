import { apiClient } from '../client'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type OperationsMemberRole = 'CREW' | 'OPERATOR'

export interface OperationsMemberItem {
  membershipId: string
  userId: string
  projectId: string
  displayName?: string | null
  role: OperationsMemberRole | string
  status?: string | null
  validFrom?: string | null
  validTo?: string | null
}

export interface OperationsMembersPage {
  items: OperationsMemberItem[]
  nextCursor: string | null
  asOf?: string | null
}

export interface OperationsMembersQuery {
  search?: string
  role?: OperationsMemberRole
  limit?: number
  cursor?: string
}

/**
 * Serialize exact query allowlist for GET /api/v1/projects/{projectId}/operations/members.
 * BE contract R03: ONLY search, role (CREW|OPERATOR), limit (1..100), cursor.
 * NEVER sends `sort` (BE returns 400 validation_error).
 */
export function buildOperationsMembersParams(query: OperationsMembersQuery = {}): Record<string, string | number> {
  const params: Record<string, string | number> = {}
  const search = query.search?.trim()
  if (search) params.search = search
  if (query.role === 'CREW' || query.role === 'OPERATOR') {
    params.role = query.role
  }
  if (typeof query.limit === 'number' && Number.isInteger(query.limit) && query.limit >= 1 && query.limit <= 100) {
    params.limit = query.limit
  }
  const cursor = query.cursor?.trim()
  if (cursor) params.cursor = cursor
  return params
}

export async function readOperationsMembers(
  projectId: string,
  query: OperationsMembersQuery = {},
  signal?: AbortSignal,
): Promise<OperationsMembersPage> {
  if (!UUID_PATTERN.test(projectId)) {
    throw new Error('Mã dự án không hợp lệ.')
  }
  const params = buildOperationsMembersParams(query)
  const { data } = await apiClient.get<OperationsMembersPage>(
    `/projects/${projectId}/operations/members`,
    { params, signal },
  )
  if (
    !data ||
    !Array.isArray(data.items) ||
    (data.nextCursor != null && (typeof data.nextCursor !== 'string' || !data.nextCursor || data.nextCursor === query.cursor))
  ) {
    throw new Error('Danh sách thành viên vận hành trả sai contract.')
  }
  for (const item of data.items) {
    if (!item?.membershipId || !item?.userId || item.projectId?.toLowerCase() !== projectId.toLowerCase()) {
      throw new Error('Danh sách thành viên vận hành không khớp phạm vi dự án hoặc thiếu membershipId/userId.')
    }
  }
  return {
    items: data.items,
    nextCursor: data.nextCursor ?? null,
    asOf: data.asOf ?? null,
  }
}
