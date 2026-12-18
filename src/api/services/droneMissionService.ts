import { apiClient } from '../client'
import { useAuthStore } from '../../store/authStore'
import { RoleCode } from '../../types/enums'
import type { DroneClip, DroneLeg, MissionCandidate } from '../../pages/(pm)/drone-review/missionOperations'

export interface MissionListItem {
  missionId: string
  missionCode?: string | null
  projectId?: string
  routeId: string
  operatorId?: string | null
  operatorName?: string | null
  droneId?: string | null
  droneName?: string | null
  assignedAt?: string | null
  dueAt?: string | null
  acceptedAt?: string | null
  firstSubmittedAt?: string | null
  isLate?: boolean | null
  state?: string | null
  needsSupplement?: boolean
  version?: string | null
}

type MissionCoverage = { sectionId: string; stripId: string; coveredM: number; requiredM: number }

export interface MissionDetail extends MissionListItem {
  aiState?: string | null
  legs: DroneLeg[]
  clips?: DroneClip[] | null
  route?: {
    centerline?: [number, number][] | null
    sections?: { sectionId?: string; fromM: number; toM: number; widthM?: number | null }[] | null
  } | null
  coverage?: MissionCoverage[] | null
  missingIntervals?: { stripId: string; fromM: number; toM: number }[] | null
  complete?: boolean | null
}

interface CursorPage<T> { items: T[]; nextCursor: string | null }

export interface MissionOffer {
  routeId: string
  operatorId: string
  geometryVersion: string
  dueAt: string
  planMode?: 'MISSION_POSITIONS'
  legs: DroneLeg[]
  verificationTargets: { caseId: string; reportId: string; pointId: string }[]
}

type MissionDecision = { reason: string } & (
  { decision: 'DISMISS'; targetDefectId: null } |
  { decision: 'LINK'; targetDefectId: string } |
  { decision: 'CONFIRM'; targetDefectId: null; classification: { defectTypeCode: string; severity: string } }
)

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isMissionId = (value: string) => uuid.test(value)

function projectMissionPath(projectId: string) {
  const { user, isAuthenticated } = useAuthStore.getState()
  if (!isAuthenticated || user?.role !== RoleCode.PROJECT_MANAGER || user.must_change_password) {
    throw new Error('Tài khoản không có quyền đọc hoặc điều phối chuyến Drone B6.')
  }
  if (!isMissionId(projectId)) throw new Error('Mã dự án không hợp lệ.')
  return '/projects/' + projectId
}

function missionPath(projectId: string, missionId: string) {
  if (!isMissionId(missionId)) throw new Error('Mã chuyến bay không hợp lệ.')
  return projectMissionPath(projectId) + '/drone-missions/' + missionId
}

function assertPage<T>(data: CursorPage<T>, cursor: string | undefined) {
  if (!Array.isArray(data?.items) || (data.nextCursor !== null &&
    (typeof data.nextCursor !== 'string' || !data.nextCursor || data.nextCursor === cursor))) {
    throw new Error('Máy chủ trả dữ liệu phân trang không hợp lệ.')
  }
  return data
}

export const droneMissionService = {
  async list(projectId: string, search: string, cursor?: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<CursorPage<MissionListItem>>(
      projectMissionPath(projectId) + '/operations/drone-missions',
      { params: { search: search.trim() || undefined, limit: 25, cursor }, signal },
    )
    const page = assertPage(data, cursor)
    if (page.items.some(item => !isMissionId(item?.missionId) || (item.projectId && item.projectId !== projectId))) {
      throw new Error('Máy chủ trả chuyến ngoài dự án đã chọn.')
    }
    return page
  },
  async read(projectId: string, missionId: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<MissionDetail>(missionPath(projectId, missionId), { signal })
    if (data?.missionId !== missionId || (data.projectId && data.projectId !== projectId) || !Array.isArray(data.legs)) {
      throw new Error('Máy chủ trả sai chuyến bay hoặc thiếu danh sách chặng.')
    }
    return data
  },
  async offer(projectId: string, body: MissionOffer, idempotencyKey: string) {
    const { data } = await apiClient.post<{ missionId: string }>(
      projectMissionPath(projectId) + '/drone-missions', body,
      { headers: { 'Idempotency-Key': idempotencyKey } },
    )
    if (!isMissionId(data?.missionId)) throw new Error('Biên nhận chưa xác định được mã chuyến bay.')
    return data
  },
  async candidates(projectId: string, missionId: string, cursor?: string, signal?: AbortSignal, search?: string) {
    if (!isMissionId(missionId)) throw new Error('Mã chuyến bay không hợp lệ.')
    const { data } = await apiClient.get<CursorPage<MissionCandidate>>(
      projectMissionPath(projectId) + '/operations/ai-candidates',
      { params: { missionId, limit: 25, cursor, search }, signal },
    )
    const page = assertPage(data, cursor)
    if (page.items.some(item => !isMissionId(item?.candidateId) || item.missionId !== missionId)) {
      throw new Error('Máy chủ trả ứng viên ngoài chuyến đã chọn.')
    }
    return page
  },
  async decide(projectId: string, candidateId: string, body: MissionDecision, version: string, idempotencyKey: string) {
    if (!isMissionId(candidateId) || !/^"[A-Za-z0-9+/]+={0,2}"$/.test(version)) {
      throw new Error('Thiếu phiên bản hiện hành của ứng viên.')
    }
    const { data } = await apiClient.post<{ candidateId: string; sourceId: string; defectId?: string | null; version: string }>(
      projectMissionPath(projectId) + '/ai-candidates/' + candidateId + '/decision', body,
      { headers: { 'If-Match': version, 'Idempotency-Key': idempotencyKey } },
    )
    if (data?.candidateId !== candidateId) throw new Error('Máy chủ trả biên nhận sai ứng viên.')
    return data
  },
}
