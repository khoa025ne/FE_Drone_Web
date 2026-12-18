export const missionStripLabels: Record<string, string> = {
  LEFT_EDGE: 'Mép trái', LEFT_LANE: 'Làn trái', CENTER: 'Giữa đường',
  RIGHT_LANE: 'Làn phải', RIGHT_EDGE: 'Mép phải',
  A: 'Dải A', B: 'Dải B',
}

export const missionPositions = ['LEFT_EDGE', 'LEFT_LANE', 'CENTER', 'RIGHT_LANE', 'RIGHT_EDGE'] as const
export type MissionPosition = typeof missionPositions[number]
type MissionInterval = Pick<DroneLeg, 'fromM' | 'toM'>

export function missionIntervals(sections: readonly MissionInterval[]): MissionInterval[] {
  let end = 0
  for (const { fromM, toM } of [...sections].sort((a, b) => a.fromM - b.fromM)) {
    if (!Number.isFinite(fromM) || !Number.isFinite(toM) || fromM < 0 || fromM > end || toM <= fromM) return []
    end = Math.max(end, toM)
  }
  const intervals: MissionInterval[] = []
  for (let fromM = 0; fromM < end; fromM += 3000) intervals.push({ fromM, toM: Math.min(fromM + 3000, end) })
  return intervals
}

export function missionOfferLegs(intervals: MissionInterval[], positions: readonly (readonly string[])[], newId = () => crypto.randomUUID()): DroneLeg[] {
  if (!intervals.length || positions.length !== intervals.length || positions.some(row =>
    !row.length || new Set(row).size !== row.length || !row.every(position => missionPositions.some(code => code === position)))) {
    throw new Error('Chọn vị trí quay cho từng chặng.')
  }
  return intervals.flatMap((interval, index) => missionPositions.filter(position => positions[index].includes(position))
    .map(stripId => ({ legId: newId(), ...interval, stripId })))
}

export function operationalMissionLink(projectId: string, missionId: string) {
  return `/pm/drone-mission/${encodeURIComponent(missionId)}?${new URLSearchParams({ projectId })}`
}

type MissionVerificationTarget = { caseId: string; reportId: string; pointId: string }
export type MissionVerificationSource = MissionVerificationTarget & { routeId: string }

export function parseMissionVerificationSource(params: URLSearchParams): MissionVerificationSource | null | undefined {
  if (!['caseId', 'reportId', 'pointId'].some(key => params.has(key))) return undefined
  const caseId = params.get('caseId') ?? ''
  const reportId = params.get('reportId') ?? ''
  const pointId = params.get('pointId') ?? ''
  const routeId = params.get('routeId') ?? ''
  const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
  return [caseId, reportId, pointId, routeId].every(id => uuid.test(id)) ? { caseId, reportId, pointId, routeId } : null
}

export function confirmedMissionVerificationTarget(
  source: MissionVerificationSource,
  verification: { caseId: string; routeId: string | null; reports: { reportId: string; points: { pointId: string; ready: boolean }[] }[] },
  inbox?: MissionVerificationTarget & { routeId: string | null; candidateRouteIds: string[]; ready: boolean; isHistorical: boolean },
): MissionVerificationTarget | undefined {
  const { caseId, reportId, pointId, routeId } = source
  if (verification.caseId !== caseId || !verification.reports.find(report => report.reportId === reportId)
    ?.points.some(point => point.pointId === pointId && !point.ready)) return undefined
  if (verification.routeId) return verification.routeId === routeId ? { caseId, reportId, pointId } : undefined
  if (inbox?.caseId === caseId && inbox.reportId === reportId && inbox.pointId === pointId && !inbox.ready && !inbox.isHistorical &&
    (inbox.routeId ? inbox.routeId === routeId : inbox.candidateRouteIds.includes(routeId))) return { caseId, reportId, pointId }
  return undefined
}

export function operationalReviewMissionId(pathname: string, id: string | undefined, params: URLSearchParams) {
  if (!/^\/pm\/drone-mission(?:\/|$)/i.test(pathname) || params.has('dataset')) return null
  return id || params.get('missionId') || null
}

export const missionStateLabels: Record<string, string> = {
  OFFERED: 'Chờ Operator nhận', ACCEPTED: 'Đã nhận', DECLINED: 'Đã từ chối',
  IN_PROGRESS: 'Đang thực hiện', SUBMITTED: 'Đã nộp', COMPLETED: 'Hoàn tất',
}

export const missionAiLabels: Record<string, string> = {
  NOT_CONNECTED: 'Chưa kết nối nguồn AI', WAITING_FOR_CLIPS: 'Chờ clip đủ điều kiện',
  PROCESSING: 'Đang xử lý', RETRYING: 'Chờ thử lại', FAILED: 'Xử lý thất bại',
  COMPLETED: 'Đã xử lý', WAITING_COVERAGE: 'Chờ đủ độ phủ', READY: 'Sẵn sàng',
}

export interface DroneLeg {
  legId: string
  fromM: number
  toM: number
  stripId: string
  parentLegId?: string | null
}

export interface DroneClip {
  clipId: string
  legId: string
  videoFileId?: string | null
  state?: string | null
  gpsState?: string | null
  qualityState?: string | null
  reason?: string | null
  generation?: number | null
  isCurrent?: boolean | null
}

export interface CandidateTrace {
  sourceStatus?: string | null
  frameFileId?: string | null
  frameFileVersion?: string | null
  timestampMs?: number | null
  boundingBox?: { x: number; y: number; width: number; height: number } | null
  sourceVideoFileId?: string | null
  clipId?: string | null
  legId?: string | null
  clipGeneration?: number | null
  missionGeometryVersion?: string | null
}

export interface MissionCandidate {
  candidateId: string
  sourceId: string
  missionId?: string
  code?: string | null
  version?: string | null
  decision?: string | null
  sourceStatus?: string | null
  canDecide?: boolean
  frameFileId?: string | null
  point?: { latitude: number; longitude: number; accuracyMeters?: number | null } | null
  trace?: CandidateTrace | null
}

export function groupMissionLegs(legs: DroneLeg[]) {
  const groups = new Map<string, DroneLeg[]>()
  const stripOrder = Object.keys(missionStripLabels)
  for (const leg of [...legs].sort((a, b) => a.fromM - b.fromM || a.toM - b.toM ||
    stripOrder.indexOf(a.stripId) - stripOrder.indexOf(b.stripId))) {
    const key = JSON.stringify([leg.fromM, leg.toM])
    const group = groups.get(key)
    if (group) group.push(leg)
    else groups.set(key, [leg])
  }
  return Array.from(groups.values())
}

/** W33 lists current clips. If multiple versions are returned, require an unambiguous current clip. */
export function currentMissionClip(clips: DroneClip[], legId: string) {
  const candidates = clips.filter(clip => clip.legId === legId && clip.isCurrent !== false &&
    !['REPLACED', 'SUPERSEDED', 'HISTORICAL'].includes(clip.state ?? ''))
  const explicit = candidates.filter(clip => clip.isCurrent === true)
  if (explicit.length === 1) return explicit[0]
  return candidates.length === 1 ? candidates[0] : undefined
}

export function clipForCandidate(candidate: MissionCandidate, clips: DroneClip[]) {
  const trace = candidate.trace
  if (!trace?.clipId || !trace.legId || !trace.sourceVideoFileId) return undefined
  const clip = currentMissionClip(clips, trace.legId)
  return clip?.clipId === trace.clipId && clip.videoFileId === trace.sourceVideoFileId &&
    (trace.clipGeneration == null || clip.generation == null || clip.generation === trace.clipGeneration)
    ? clip : undefined
}

export function candidatePoint(candidate?: MissionCandidate): [number, number] | null {
  const point = candidate?.point
  if (!point || !Number.isFinite(point.longitude) || !Number.isFinite(point.latitude) ||
    Math.abs(point.longitude) > 180 || Math.abs(point.latitude) > 90) return null
  return [point.longitude, point.latitude]
}

export function candidateVersion(candidate: MissionCandidate) {
  const version = candidate.version?.trim()
  if (!version || !/^(?:"[A-Za-z0-9+/]+={0,2}"|[A-Za-z0-9+/]+={0,2})$/.test(version)) return null
  return version.startsWith('"') ? version : '"' + version + '"'
}

export function canDecideMissionCandidate(candidate: MissionCandidate, clips: DroneClip[]) {
  return candidate.canDecide === true && candidate.sourceStatus === 'READY' &&
    (!candidate.trace?.clipId || Boolean(clipForCandidate(candidate, clips))) && Boolean(candidateVersion(candidate))
}

export const isSourceNotReady = (error: unknown) => {
  const response = (error as { response?: { status?: number; data?: { code?: string } } } | null)?.response
  return response?.status === 409 && response.data?.code === 'source_not_ready'
}

const missionTimeFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
export function formatMissionTimestamp(value?: string | null) {
  if (!value || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? missionTimeFormat.format(date) : null
}

export function missionDueRefreshDelay(missions: readonly {
  dueAt?: string | null; firstSubmittedAt?: string | null; isLate?: boolean | null
}[], now = Date.now()) {
  let nearest = Infinity
  for (const mission of missions) {
    if (!mission.dueAt || mission.firstSubmittedAt || mission.isLate !== false) continue
    const due = Date.parse(mission.dueAt)
    if (due >= now) nearest = Math.min(nearest, due)
  }
  return Number.isFinite(nearest) ? Math.min(2_147_483_647, nearest - now + 100) : false
}
