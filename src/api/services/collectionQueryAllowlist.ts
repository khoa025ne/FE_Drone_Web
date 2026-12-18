/**
 * Exact query parameter allowlists per BE review R03/R05 (SHA 54bf8afa70e4680884025bd7ee7fb25a3d31d63b).
 * Sending unknown query params causes BE 400 validation_error; these builders strip forbidden keys deterministically.
 */

export type OldestNewestSort = 'oldest' | 'newest'

export function buildOfflinePackagesQuery(q: {
  limit?: number
  cursor?: string
  search?: string
  sort?: OldestNewestSort
} = {}): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  if (typeof q.limit === 'number' && Number.isInteger(q.limit) && q.limit >= 1 && q.limit <= 100) out.limit = q.limit
  if (q.cursor?.trim()) out.cursor = q.cursor.trim()
  if (q.search?.trim()) out.search = q.search.trim()
  if (q.sort === 'oldest' || q.sort === 'newest') out.sort = q.sort
  return out
}

export function buildRetentionEvaluationsQuery(q: {
  limit?: number
  cursor?: string
  search?: string
  sort?: OldestNewestSort
} = {}): Record<string, string | number> {
  return buildOfflinePackagesQuery(q)
}

export function buildAiMockRunsQuery(q: {
  limit?: number
  cursor?: string
  search?: string
  datasetId?: string
  surveyTaskId?: string
} = {}): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  if (typeof q.limit === 'number' && Number.isInteger(q.limit) && q.limit >= 1 && q.limit <= 100) out.limit = q.limit
  if (q.cursor?.trim()) out.cursor = q.cursor.trim()
  if (q.search?.trim()) out.search = q.search.trim()
  if (q.datasetId?.trim()) out.datasetId = q.datasetId.trim()
  if (q.surveyTaskId?.trim()) out.surveyTaskId = q.surveyTaskId.trim()
  return out
}

export function buildExportsQuery(q: {
  limit?: number
  cursor?: string
  sort?: OldestNewestSort
} = {}): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  if (typeof q.limit === 'number' && Number.isInteger(q.limit) && q.limit >= 1 && q.limit <= 100) out.limit = q.limit
  if (q.cursor?.trim()) out.cursor = q.cursor.trim()
  if (q.sort === 'oldest' || q.sort === 'newest') out.sort = q.sort
  return out
}
