export type EvidenceRef = { fileId: string; sourceId: string }
export type VerificationTarget =
  | { caseId: string; reportId: string; pointId: string }
  | { sourceResultId: string; pointId: string }

export function isOperationalId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
}

export function sameId(first: unknown, second: unknown): boolean {
  return isOperationalId(first) && isOperationalId(second) && first.toLowerCase() === second.toLowerCase()
}

type TargetIssue = { source: 'expected' | 'saved'; index: number; kind: 'invalid' | 'duplicate' | 'missing' | 'unexpected' }

function targetKeys(values: readonly unknown[], source: TargetIssue['source'], issues: TargetIssue[]) {
  const keys = new Map<string, number>()
  const points = new Set<string>()
  for (const [index, value] of values.entries()) {
    if (!value || typeof value !== 'object') {
      issues.push({ source, index, kind: 'invalid' })
      continue
    }
    const target = value as Record<string, unknown>
    const keysForSource = 'sourceResultId' in target
      ? ['sourceResultId', 'pointId']
      : ['caseId', 'reportId', 'pointId']
    const ids = keysForSource.map(key => target[key])
    if (Object.keys(target).length !== keysForSource.length || !ids.every(isOperationalId)) {
      issues.push({ source, index, kind: 'invalid' })
      continue
    }
    const normalized = ids.map(id => id.toLowerCase())
    const pointId = normalized[normalized.length - 1]
    const key = keysForSource[0] + ':' + normalized.join(':')
    if (points.has(pointId)) issues.push({ source, index, kind: 'duplicate' })
    points.add(pointId)
    keys.set(key, index)
  }
  return keys
}

/** B09 compares lineage and point identity, in any order. Duplicate point IDs are invalid across both source types. */
export function compareVerificationTargets(expected: readonly unknown[], saved: unknown): TargetIssue[] {
  const issues: TargetIssue[] = []
  const expectedKeys = targetKeys(expected, 'expected', issues)
  if (expectedKeys.size === 0) issues.push({ source: 'expected', index: 0, kind: 'invalid' })
  if (!Array.isArray(saved)) return [...issues, { source: 'saved', index: 0, kind: 'invalid' }]
  const savedKeys = targetKeys(saved, 'saved', issues)
  for (const [key, index] of expectedKeys) {
    if (!savedKeys.has(key)) issues.push({ source: 'expected', index, kind: 'missing' })
  }
  for (const [key, index] of savedKeys) {
    if (!expectedKeys.has(key)) issues.push({ source: 'saved', index, kind: 'unexpected' })
  }
  return issues
}

export function scopedEvidence(photos: readonly Partial<EvidenceRef>[] | undefined,
  refs: readonly EvidenceRef[] | undefined, requireExactPair = true): EvidenceRef[] {
  if (!Array.isArray(photos) || !Array.isArray(refs)) return []
  const matches: EvidenceRef[] = []
  for (const photo of photos) {
    if (!isOperationalId(photo?.fileId) || (requireExactPair && !isOperationalId(photo.sourceId))) continue
    const candidates = refs.filter(ref => sameId(photo.fileId, ref?.fileId) &&
      isOperationalId(ref?.sourceId) && (!requireExactPair || sameId(photo.sourceId, ref.sourceId)))
    if (candidates.length === 1) matches.push(candidates[0])
  }
  return matches
}

/** W35 proof is URL-bound. Guard the origin, scope and source before obtaining the blob. */
export function operationalEvidenceUrl(contentUrl: string, baseUrl: string, expectedPath: string, sourceId: string, thumbnail: boolean): string {
  const base = new URL(baseUrl)
  const url = new URL(contentUrl, base)
  if (url.origin !== base.origin || url.username || url.password || url.hash ||
      url.pathname !== expectedPath || url.searchParams.getAll('sourceId').length !== 1 ||
      !sameId(url.searchParams.get('sourceId'), sourceId) || url.searchParams.getAll('proof').length !== 1 ||
      !url.searchParams.get('proof') || url.searchParams.has('thumbnail')) {
    throw new Error('Đường dẫn ảnh không khớp nguồn bằng chứng.')
  }
  return url.href + (thumbnail ? '&thumbnail=true' : '')
}

export function operationalResultVisible(role: string | undefined, item: { kind?: string | null; state?: string | null; canReview?: boolean }) {
  return role === 'PROJECT_MANAGER' ||
    (role === 'SUPERVISOR' && item.kind === 'FAST_TRACK' && item.state === 'ACCEPTED' && item.canReview === false)
}
