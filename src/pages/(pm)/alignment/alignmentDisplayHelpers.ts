import type { GeometryDraftView, GeometryPoint, RoadGeometryVersionView } from '../../../api/services/alignmentService'
import { stationKmLabel } from '../../../utils/proposalMapChainage'

/**
 * Resolve stationOriginMeters without falling into the `Number('') === 0` trap.
 * Returns `null` when station origin is genuinely unknown; preserves explicit `0`.
 */
export function resolveStationOriginMeters(
  formOrigin: string | null | undefined,
  draftOrigin: number | null | undefined,
  geometryOrigin: number | null | undefined,
): number | null {
  const trimmed = typeof formOrigin === 'string' ? formOrigin.trim() : ''
  if (trimmed !== '') {
    const parsed = Number(trimmed)
    if (Number.isFinite(parsed)) return parsed
  }
  if (typeof draftOrigin === 'number' && Number.isFinite(draftOrigin)) return draftOrigin
  if (typeof geometryOrigin === 'number' && Number.isFinite(geometryOrigin)) return geometryOrigin
  return null
}

/**
 * Compute engineering metric length (in meters) from verified projected metric coordinates.
 * Never used on WGS84 degree coordinates.
 */
export function computeEngineeringLineLengthMeters(points: GeometryPoint[] | null | undefined): number {
  if (!Array.isArray(points) || points.length < 2) return 0
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    if (!Number.isFinite(a?.x) || !Number.isFinite(a?.y) || !Number.isFinite(b?.x) || !Number.isFinite(b?.y)) {
      return 0
    }
    total += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return Number.isFinite(total) && total > 0 ? total : 0
}

export type HeaderLengthKind =
  | 'LOADING'
  | 'ERROR'
  | 'VALID'
  | 'LEGACY_MISSING_METADATA'
  | 'DRAFT_NO_PREVIEW'
  | 'NO_RECORD'

export interface HeaderLengthState {
  kind: HeaderLengthKind
  sourceLabel: string
  message: string
}

export function resolveHeaderLengthState(params: {
  loading: boolean
  error: string
  displayTotalKm: number
  hasCenterline: boolean
  geometry: Pick<RoadGeometryVersionView, 'versionNo' | 'lengthMeters' | 'metadataStatus' | 'sourceDraftId'> | null | undefined
  draft: Pick<GeometryDraftView, 'status' | 'sourceKind'> | null | undefined
  alignmentStatus: 'DRAFT' | 'PENDING_APPROVAL' | 'SUBMITTED' | 'REJECTED' | 'CONFIRMED'
}): HeaderLengthState {
  const { loading, error, displayTotalKm, hasCenterline, geometry, draft, alignmentStatus } = params

  if (Number.isFinite(displayTotalKm) && displayTotalKm > 0) {
    if (geometry && (!draft || draft.status === 'CONFIRMED')) {
      const ver = Number.isInteger(geometry.versionNo) && geometry.versionNo > 0 ? ` v${geometry.versionNo}` : ''
      return {
        kind: 'VALID',
        sourceLabel: `Đã xác nhận${ver}`,
        message: '',
      }
    }
    if (alignmentStatus === 'SUBMITTED' || draft?.status === 'SUBMITTED') {
      return {
        kind: 'VALID',
        sourceLabel: 'Hồ sơ đã trình',
        message: '',
      }
    }
    if (draft?.sourceKind === 'NATIVE_ALIGNMENT') {
      return {
        kind: 'VALID',
        sourceLabel: 'Xem trước nháp',
        message: '',
      }
    }
    return {
      kind: 'VALID',
      sourceLabel: draft ? 'Bản nháp' : 'Ước tính cục bộ',
      message: '',
    }
  }

  if (loading) {
    return {
      kind: 'LOADING',
      sourceLabel: '',
      message: 'Đang tải hình học tuyến…',
    }
  }

  if (error) {
    return {
      kind: 'ERROR',
      sourceLabel: '',
      message: error,
    }
  }

  if (geometry && hasCenterline) {
    return {
      kind: 'LEGACY_MISSING_METADATA',
      sourceLabel: 'Thiếu metadata',
      message: 'Đã đọc tim tuyến nhưng thiếu chiều dài hợp lệ (metadata chưa đầy đủ).',
    }
  }

  if (draft && !hasCenterline) {
    return {
      kind: 'DRAFT_NO_PREVIEW',
      sourceLabel: 'Bản nháp',
      message: 'Bản nháp chưa có dữ liệu chiều dài xem trước.',
    }
  }

  return {
    kind: 'NO_RECORD',
    sourceLabel: '',
    message: 'Chưa có dữ liệu chiều dài',
  }
}

export function resolveWidthLockReason(params: {
  isSupervisor: boolean
  isMainline: boolean
  loading: boolean
  error: string
  contentLocked: boolean
  alignmentStatus: 'DRAFT' | 'PENDING_APPROVAL' | 'SUBMITTED' | 'REJECTED' | 'CONFIRMED'
  hasCenterline: boolean
  importedLengthKm: number
  busy: boolean
  pending: boolean
  conflict: boolean
}): string {
  const {
    isSupervisor,
    isMainline,
    loading,
    error,
    contentLocked,
    alignmentStatus,
    hasCenterline,
    importedLengthKm,
    busy,
    pending,
    conflict,
  } = params

  if (isSupervisor) return 'Vai trò Giám sát chỉ có quyền xem và thẩm duyệt.'
  if (!isMainline) return 'Chỉ chỉnh sửa hồ sơ bề rộng trên trục chính.'
  if (loading) return 'Đang tải dữ liệu hình học từ máy chủ.'
  if (error) return 'Chưa thể chỉnh sửa do lỗi tải hồ sơ; hãy nhấn Tải lại.'
  if (alignmentStatus === 'CONFIRMED') return 'Hình học đã xác nhận (chỉ đọc). Hãy lập bản nháp mới nếu cần điều chỉnh.'
  if (alignmentStatus === 'SUBMITTED' || alignmentStatus === 'PENDING_APPROVAL') {
    return 'Hồ sơ đã trình — đang chờ Giám sát thẩm duyệt.'
  }
  if (busy) return 'Đang xử lý yêu cầu lưu hoặc đọc lại hồ sơ.'
  if (pending || conflict) return 'Cần đối chiếu yêu cầu đang chờ hoặc xung đột phiên bản trước khi chỉnh sửa.'
  if (contentLocked) return 'Hồ sơ hiện đang khóa chỉnh sửa theo trạng thái máy chủ.'
  if (!hasCenterline) return 'Chưa có tim tuyến nguồn. Hãy nhập tuyến trước khi khai báo bề rộng.'
  if (!Number.isFinite(importedLengthKm) || importedLengthKm <= 0) {
    return 'Chưa có chiều dài hợp lệ từ hồ sơ nguồn để khai báo các khoảng bề rộng.'
  }
  return ''
}

export function formatIntervalRangeLabel(
  fromOffsetMeters: number | null | undefined,
  toOffsetMeters: number | null | undefined,
  stationOriginMeters: number | null | undefined,
  fallbackStartKm?: number,
  fallbackEndKm?: number,
): string {
  const hasOrigin = typeof stationOriginMeters === 'number' && Number.isFinite(stationOriginMeters)
  const hasOffsets =
    typeof fromOffsetMeters === 'number' &&
    Number.isFinite(fromOffsetMeters) &&
    typeof toOffsetMeters === 'number' &&
    Number.isFinite(toOffsetMeters)

  if (hasOrigin && hasOffsets) {
    return `${stationKmLabel(Math.round(stationOriginMeters + fromOffsetMeters))} – ${stationKmLabel(Math.round(stationOriginMeters + toOffsetMeters))}`
  }
  if (hasOrigin && Number.isFinite(fallbackStartKm) && Number.isFinite(fallbackEndKm)) {
    return `${stationKmLabel(Math.round(fallbackStartKm! * 1000))} – ${stationKmLabel(Math.round(fallbackEndKm! * 1000))}`
  }
  if (hasOffsets) {
    return `${Math.round(fromOffsetMeters)} m – ${Math.round(toOffsetMeters)} m`
  }
  return 'Chưa xác định lý trình'
}
