import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { projectCatalogQuery } from '../../../api/services/projectQueries'
import { aiApiErrorText } from '../../../api/services/aiRunDetailService'
import { droneMissionService, isMissionId, type MissionDetail } from '../../../api/services/droneMissionService'
import { SOURCE_VIDEO_PURPOSE } from '../../../api/services/sourceVideoService'
import { useRecordProject } from '../../../components/layout/OfficeProject'
import { useRouteBreadcrumb } from '../../../components/layout/BreadcrumbContext'
import { EmptyState, ErrorState, SkeletonLayout } from '../../../components/ui/StateBlocks'
import { useAuthStore } from '../../../store/authStore'
import { useToastStore } from '../../../store/toastStore'
import { RoleCode } from '../../../types/enums'
import { SourceVideoPanel } from '../surveys/SourceVideoPanel'
import { formatDefectTypeLabel } from '../../../api/services/surveyService'
import { useDetectionFrame } from './DetectionFrame'
import { detectionBoxStyle } from './droneTelemetry'
import {
  canDecideMissionCandidate, candidatePoint, candidateVersion, clipForCandidate, currentMissionClip, formatMissionTimestamp, groupMissionLegs,
  isSourceNotReady, missionAiLabels, missionDueRefreshDelay, missionStateLabels, missionStripLabels, type MissionCandidate,
} from './missionOperations'

const RouteMap = lazy(() => import('../../../components/maps/TaskRouteMap').then(module => ({ default: module.RouteMap })))
const emptyCoords: [number, number][] = []
const emptySegments: [] = []
const noPick = () => {}
const sourceLabels: Record<string, string> = {
  READY: 'Nguồn hiện hành', HISTORICAL: 'Nguồn lịch sử', SOURCE_NOT_READY: 'Nguồn chưa sẵn sàng',
}
const clipLabels: Record<string, string> = {
  GPS_GAP: 'Thiếu GPS', SUPPLEMENT_REQUIRED: 'Cần bổ sung', VERIFIED: 'Đã xác thực',
  READY: 'Sẵn sàng', PENDING: 'Đang chờ', PROCESSING: 'Đang xử lý', FAILED: 'Thất bại',
  UPLOADED: 'Đã tải lên', REJECTED: 'Không đạt', PASSED: 'Đạt', MISSING: 'Còn thiếu',
}

const rangeLabel = (from: number, to: number) => [from, to].map(value => 'Km ' + value / 1000).join(' – ')
const statusLabel = (labels: Record<string, string>, state?: string | null) => state ? labels[state] || 'Trạng thái chưa được nhận diện' : 'Chưa có dữ liệu'
const centerline = (coords?: [number, number][] | null) => Array.isArray(coords) && coords.length > 1 &&
  coords.every(point => Array.isArray(point) && point.length === 2 &&
    Number.isFinite(point[0]) && Math.abs(point[0]) <= 180 && Number.isFinite(point[1]) && Math.abs(point[1]) <= 90)
  ? coords : emptyCoords

function CandidateFrame({ projectId, candidate }: { projectId: string; candidate: MissionCandidate }) {
  const trace = candidate.trace
  const fileId = trace?.frameFileId ?? candidate.frameFileId
  const frame = useDetectionFrame(fileId ? { projectId, frameFileId: fileId, frameFileVersion: trace?.frameFileVersion || undefined } : null, true)
  const box = detectionBoxStyle(trace?.boundingBox ?? undefined)
  return <div>
    {frame.isLoading && <p role="status">Đang tải khung hình…</p>}
    {frame.isError && <p role="alert">{aiApiErrorText(frame.error)}</p>}
    {!fileId && <p>Chưa có ảnh khung hình.</p>}
    {frame.data && !frame.isError && <div className="relative inline-block max-w-full overflow-hidden rounded-lg">
      <img src={frame.data} alt="Khung hình ứng viên AI" className="block max-h-[420px] max-w-full" />
      {box && <span aria-hidden="true" className="pointer-events-none absolute border-2 border-[var(--accent)]" style={box} />}
    </div>}
  </div>
}

function CandidateDecision({ projectId, candidate, clips, current, onRefresh, onSourceLost }: {
  projectId: string; candidate: MissionCandidate; clips: NonNullable<MissionDetail['clips']>; current: boolean
  onRefresh: () => Promise<unknown>; onSourceLost: () => void
}) {
  const [decision, setDecision] = useState<'CONFIRM' | 'LINK' | 'DISMISS'>('CONFIRM')
  const [reason, setReason] = useState('')
  const [defectTypeCode, setDefectTypeCode] = useState(candidate.code ?? '')
  const [severity, setSeverity] = useState('')
  const [targetId, setTargetId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const intent = useRef<{ signature: string; key: string } | null>(null)
  const inFlight = useRef(false)
  const scope = useRef(true)
  useEffect(() => { scope.current = true; return () => { scope.current = false } }, [])
  const writable = current && canDecideMissionCandidate(candidate, clips)
  const valid = reason.trim() && (decision === 'DISMISS' || (decision === 'LINK' ? isMissionId(targetId.trim()) : defectTypeCode.trim() && severity))
  const submit = async () => {
    const etag = candidateVersion(candidate)
    if (!valid || !writable || !etag || inFlight.current) return
    const payload = decision === 'CONFIRM'
      ? { decision, reason: reason.trim(), targetDefectId: null, classification: { defectTypeCode: defectTypeCode.trim(), severity } }
      : decision === 'LINK' ? { decision, reason: reason.trim(), targetDefectId: targetId.trim() }
        : { decision, reason: reason.trim(), targetDefectId: null }
    const signature = JSON.stringify([candidate.candidateId, etag, payload])
    if (intent.current?.signature !== signature) intent.current = { signature, key: crypto.randomUUID() }
    const startEpoch = useAuthStore.getState().authEpoch
    inFlight.current = true
    setBusy(true); setError('')
    try {
      await droneMissionService.decide(projectId, candidate.candidateId, payload, etag, intent.current.key)
      if (useAuthStore.getState().authEpoch !== startEpoch || !scope.current) return
      await onRefresh()
      if (useAuthStore.getState().authEpoch !== startEpoch || !scope.current) return
      intent.current = null
      useToastStore.getState().success('Đã lưu quyết định ứng viên AI.')
    } catch (cause) {
      if (useAuthStore.getState().authEpoch !== startEpoch || !scope.current) return
      if (isSourceNotReady(cause)) { onSourceLost(); return }
      const status = (cause as { response?: { status?: number } })?.response?.status
      setError(aiApiErrorText(cause))
      if (status === 412 || status === 409) await onRefresh()
    } finally {
      inFlight.current = false
      if (scope.current) setBusy(false)
    }
  }
  if (!writable && !error && !busy) return null
  return <form className="space-y-3" onSubmit={event => { event.preventDefault(); void submit() }}>
    <fieldset disabled={!writable || busy} className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Quyết định
        <select className="rg-field" value={decision} onChange={event => setDecision(event.target.value as typeof decision)}>
          <option value="CONFIRM">Xác nhận tạo lỗi</option><option value="LINK">Gắn lỗi hiện có</option><option value="DISMISS">Báo sai</option>
        </select>
      </label>
      {decision === 'CONFIRM' && <>
        <label className="grid gap-1 text-sm">Mã loại lỗi<input className="rg-field" value={defectTypeCode} onChange={event => setDefectTypeCode(event.target.value)} required /></label>
        <label className="grid gap-1 text-sm">Mức độ<select className="rg-field" value={severity} onChange={event => setSeverity(event.target.value)} required>
          <option value="">Chọn mức độ</option><option value="LOW">Nhẹ</option><option value="MEDIUM">Trung bình</option><option value="HIGH">Nặng</option><option value="CRITICAL">Nguy cấp</option>
        </select></label>
      </>}
      {decision === 'LINK' && <label className="grid gap-1 text-sm">ID lỗi đích<input className="rg-field" value={targetId} onChange={event => setTargetId(event.target.value)} required /></label>}
      <label className="grid gap-1 text-sm sm:col-span-2">Lý do<textarea className="rg-field" value={reason} onChange={event => setReason(event.target.value)} required /></label>
    </fieldset>
    {error && <p role="alert" className="rg-alert rg-alert-error">{error}</p>}
    <button type="submit" disabled={!valid || !writable || busy}
      className="rg-btn [background:var(--cta-bg)] hover:[background:var(--cta-hover-bg)] text-[var(--cta-fg)] disabled:opacity-50">
      {busy ? 'Đang lưu…' : 'Lưu quyết định'}</button>
  </form>
}

export function OperationalMissionReview({ projectId, missionId }: { projectId: string; missionId: string }) {
  const actorId = useAuthStore(s => s.user?.id)
  const role = useAuthStore(s => s.user?.role)
  const epoch = useAuthStore(s => s.authEpoch)
  const catalog = useQuery({ ...projectCatalogQuery(epoch, actorId, role), enabled: role === RoleCode.PROJECT_MANAGER, retry: false })
  const allowed = role === RoleCode.PROJECT_MANAGER && catalog.isSuccess &&
    catalog.data.some(project => project.id === projectId) && isMissionId(missionId)
  const query = useQuery({
    queryKey: ['operational-drone-mission', epoch, actorId, role, projectId, missionId],
    queryFn: ({ signal }) => droneMissionService.read(projectId, missionId, signal),
    refetchInterval: query => query.state.data ? missionDueRefreshDelay([query.state.data]) : false,
    enabled: allowed, retry: false,
  })
  const mission = query.isError || !allowed ? undefined : query.data
  useRecordProject(mission ? projectId : undefined)
  useRouteBreadcrumb(mission ? { currentLabel: mission.missionCode || 'Chuyến bay' } : null)
  if (role !== RoleCode.PROJECT_MANAGER || (catalog.isSuccess && !allowed)) {
    return <EmptyState title="Tài khoản không có quyền mở chuyến bay này" />
  }
  if (catalog.isError || query.isError) return <ErrorState message={aiApiErrorText(catalog.error ?? query.error)}
    onRetry={() => { void (catalog.isError ? catalog.refetch() : query.refetch()) }} />
  if (!mission) return <SkeletonLayout variant="dashboard" />
  return <MissionReviewContent key={JSON.stringify([epoch, projectId, missionId])} projectId={projectId}
    epoch={epoch} mission={mission} refreshing={query.isFetching} onRefresh={query.refetch} />
}

function MissionReviewContent({ projectId, epoch, mission, refreshing, onRefresh }: {
  projectId: string; epoch: number; mission: MissionDetail; refreshing: boolean; onRefresh: () => Promise<unknown>
}) {
  const [search, setSearch] = useSearchParams()
  const [legId, setLegId] = useState('')
  const [sourceLost, setSourceLost] = useState(false)
  const selectedId = search.get('candidateId')?.toLowerCase() ?? ''
  const clips = mission.clips ?? []
  const clipScope = JSON.stringify([mission.version, clips.map(clip => [clip.clipId, clip.videoFileId, clip.generation, clip.isCurrent, clip.state])])
  const list = useInfiniteQuery({
    queryKey: ['operational-ai-candidates', epoch, projectId, mission.missionId, clipScope],
    queryFn: ({ pageParam, signal }) => droneMissionService.candidates(projectId, mission.missionId, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor ?? undefined,
    retry: false,
  })
  const candidates = [...new Map(list.data?.pages.flatMap(page => page.items).map(row => [row.candidateId, row])).values()]
  const listedCandidate = candidates.find(row => row.candidateId.toLowerCase() === selectedId)
  const lookupNeeded = list.isSuccess && !listedCandidate && isMissionId(selectedId) && !sourceLost
  const lookup = useQuery({
    queryKey: ['operational-ai-candidate', epoch, projectId, mission.missionId, clipScope, selectedId],
    queryFn: async ({ signal }) => {
      const page = await droneMissionService.candidates(projectId, mission.missionId, undefined, signal, selectedId)
      return page.items.find(row => row.candidateId.toLowerCase() === selectedId) ?? null
    },
    enabled: lookupNeeded, retry: false,
  })
  const lookupError = lookupNeeded ? lookup.error : null
  const invalidated = isSourceNotReady(list.error) || isSourceNotReady(lookupError)
  const unavailable = sourceLost || invalidated
  const linkedCandidate = lookupNeeded && lookup.isSuccess ? lookup.data ?? undefined : undefined
  const candidate = unavailable || list.isError ? undefined : listedCandidate ?? linkedCandidate
  const selectCandidate = useCallback((id: string) => setSearch(previous => {
    const params = new URLSearchParams(previous)
    if (id) params.set('candidateId', id)
    else params.delete('candidateId')
    return params
  }, { replace: true }), [setSearch])
  useEffect(() => {
    if (selectedId && invalidated) {
      setSourceLost(true)
      selectCandidate('')
    }
  }, [selectedId, invalidated, selectCandidate])
  const matched = candidate && clipForCandidate(candidate, clips)
  const selectedClip = currentMissionClip(clips, legId)
  const point = candidatePoint(candidate)
  const coords = centerline(mission.route?.centerline)
  const lng = point?.[0], lat = point?.[1]
  const markers = useMemo(() => lng !== undefined && lat !== undefined
    ? [{ point: [lng, lat] as [number, number], label: 'Điểm ứng viên AI', defect: true }] : [], [lng, lat])
  const refresh = async () => {
    const requests = [onRefresh(), list.refetch()]
    if (lookupNeeded) requests.push(lookup.refetch())
    await Promise.all(requests)
    setSourceLost(false)
  }
  const sourceLostHandler = () => { selectCandidate(''); setSourceLost(true); void list.refetch() }
  const readbackPreview = useCallback(() => { void onRefresh() }, [onRefresh])

  return <div className="mx-auto max-w-screen-2xl min-w-0 space-y-4 pb-10 text-[var(--foreground)]">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><Link className="rg-btn" to={'/pm/surveys?' + new URLSearchParams({ projectId, flightSource: 'missions' })}>Danh sách chuyến</Link>
        <h1 className="mt-2 text-2xl font-bold">Chuyến bay{mission.missionCode && <> <span className="font-mono">{mission.missionCode}</span></>}</h1></div>
      <button type="button" className="rg-btn" disabled={refreshing || list.isFetching} onClick={() => { void refresh() }}>Tải lại chuyến</button>
    </header>
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {([
        ['Trạng thái', statusLabel(missionStateLabels, mission.state)], ['Operator', mission.operatorName],
        ['Thiết bị', mission.droneName], ['Đã giao', formatMissionTimestamp(mission.assignedAt)],
        ['Hạn nộp', formatMissionTimestamp(mission.dueAt)], ['Đã nhận', formatMissionTimestamp(mission.acceptedAt)],
        ['Nộp đủ lần đầu', formatMissionTimestamp(mission.firstSubmittedAt) ?? 'Chưa ghi nhận'],
        ['Tình trạng hạn nộp', mission.isLate == null ? null : mission.isLate
          ? (mission.firstSubmittedAt ? 'Nộp trễ' : 'Quá hạn')
          : (mission.firstSubmittedAt ? 'Nộp đúng hạn' : 'Trong hạn')],
      ] as const).map(([label, value]) => <div key={label} className="rg-holo-card rounded-xl p-3">
        <dt className="text-xs text-[var(--text-secondary)]">{label}</dt><dd className="mt-1 tabular-nums">{value || 'Chưa có dữ liệu'}</dd>
      </div>)}
    </dl>
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <section className="rg-holo-card min-w-0 space-y-4 rounded-xl p-4">
        <h2 className="font-semibold">Tuyến tại thời điểm giao</h2>
        {coords.length || point ? <Suspense fallback={<p role="status">Đang mở bản đồ…</p>}>
          <RouteMap singlePoint={!coords.length} coords={coords} markers={markers} segments={emptySegments}
            sourcesReady reference={null} start={null} end={null} onPick={noPick} readOnly />
        </Suspense> : <p>Chưa có hình học tuyến trong bản chụp.</p>}
        {mission.route?.sections?.length ? <ul className="flex flex-wrap gap-2 text-xs">
          {mission.route.sections.map((section, index) => <li className="rounded-md border border-[var(--border)] p-2 font-mono"
            key={section.sectionId || index}>{rangeLabel(section.fromM, section.toM)}{section.widthM != null && ' · rộng ' + section.widthM + ' m'}</li>)}
        </ul> : null}
        <h3 className="text-sm font-semibold">Chặng và clip hiện hành</h3>
        {groupMissionLegs(mission.legs).map(group => <div key={group[0].legId} className="space-y-1">
          <p className="text-xs font-mono tabular-nums">{rangeLabel(group[0].fromM, group[0].toM)}</p>
          <div className="grid gap-1">
            {group.map(leg => {
              const clip = currentMissionClip(clips, leg.legId)
              return <button key={leg.legId} type="button" className="rg-btn justify-between gap-2 text-left" aria-pressed={legId === leg.legId}
                onClick={() => setLegId(leg.legId)}>
                <span>{missionStripLabels[leg.stripId] ?? leg.stripId}{leg.parentLegId ? ' · Bổ sung' : ''}</span>
                <span className="text-xs">{clip ? 'GPS · ' + statusLabel(clipLabels, clip.gpsState) : 'Chưa có clip'}</span>
              </button>
            })}
          </div>
        </div>)}
        {!mission.legs.length && <p>Chưa có chặng bay.</p>}
        {selectedClip && <p className="text-sm">Mức nộp clip · {statusLabel(clipLabels, selectedClip.state)}</p>}
        {selectedClip?.reason && <p className="text-sm">{selectedClip.reason}</p>}
        {selectedClip?.qualityState && <p className="text-sm">Chất lượng hình ảnh · {statusLabel(clipLabels, selectedClip.qualityState)}</p>}
        {selectedClip?.videoFileId && <SourceVideoPanel key={JSON.stringify([selectedClip.clipId, selectedClip.generation, selectedClip.videoFileId])}
          previewOnly onPreviewAbsent={readbackPreview} seekTimeMs={matched?.clipId === selectedClip.clipId ? candidate?.trace?.timestampMs : null}
          sourceFiles={[{ fileId: selectedClip.videoFileId, purpose: SOURCE_VIDEO_PURPOSE }]} />}
      </section>
      <section className="rg-holo-card min-w-0 space-y-4 rounded-xl p-4">
        <h2 className="font-semibold">Độ phủ và thẩm định AI</h2>
        <p>AI · {statusLabel(missionAiLabels, mission.aiState)}</p>
        {mission.complete != null && <p>Độ phủ · {mission.complete ? 'Đủ' : 'Chưa đủ'}</p>}
        {mission.coverage?.length ? <ul className="space-y-1 text-sm">{mission.coverage.map(item => <li key={item.sectionId + ':' + item.stripId}>
          {missionStripLabels[item.stripId] || item.stripId} · <span className="font-mono">{item.coveredM}/{item.requiredM} m</span>
        </li>)}</ul> : <p>Chưa có số liệu độ phủ.</p>}
        {mission.missingIntervals?.map((gap, index) => <p key={index} className="text-sm">Khoảng thiếu · {missionStripLabels[gap.stripId] ?? gap.stripId} · {rangeLabel(gap.fromM, gap.toM)}</p>)}
        <h3 className="text-sm font-semibold">Ứng viên AI</h3>
        {unavailable ? <div role="status"><p>Nguồn khung hình của chuyến chưa sẵn sàng.</p>
          <button type="button" className="rg-btn" onClick={() => { selectCandidate(''); void refresh() }}>Đọc lại nguồn</button></div>
          : list.isError ? <ErrorState message={aiApiErrorText(list.error)} onRetry={() => { void list.refetch() }} />
            : list.isPending ? <p role="status">Đang tải ứng viên…</p>
              : !candidates.length ? <EmptyState embedded title="Chưa có ứng viên AI phù hợp" />
                : <ul className="grid gap-1">{candidates.map(row => <li key={row.candidateId}>
                  <button type="button" className="rg-btn w-full justify-between gap-2 text-left" aria-pressed={row.candidateId === selectedId}
                    onClick={() => selectCandidate(row.candidateId)}>
                    <span>{formatDefectTypeLabel(row.code)}</span><span className="text-xs">{statusLabel(sourceLabels, row.sourceStatus)}</span>
                  </button>
                </li>)}</ul>}
        {!list.isError && !unavailable && list.hasNextPage && <button type="button" className="rg-btn" disabled={list.isFetchingNextPage}
          onClick={() => { void list.fetchNextPage() }}>Tải thêm ứng viên</button>}
        {lookupNeeded && lookup.isPending && <p role="status">Đang tải ứng viên từ liên kết…</p>}
        {!unavailable && lookupError && <ErrorState message={aiApiErrorText(lookupError)} onRetry={() => { void lookup.refetch() }} />}
        {!unavailable && selectedId && !candidate && list.isSuccess && (!isMissionId(selectedId) || lookup.isSuccess) &&
          <p role="status">Ứng viên trong liên kết không có trong chuyến này.</p>}
        {candidate && <div className="space-y-3 border-t border-[var(--border)] pt-4">
          <p className="text-sm">{point ? 'Tọa độ ' + point[1] + ', ' + point[0] : 'Ứng viên chưa có tọa độ xác minh.'}</p>
          <CandidateFrame key={candidate.candidateId} projectId={projectId} candidate={candidate} />
          {matched ? <button type="button" className="rg-btn" onClick={() => setLegId(matched.legId)}>
            Mở clip nguồn{candidate.trace?.timestampMs != null && ' · ' + candidate.trace.timestampMs + ' ms'}
          </button> : <p className="text-xs text-[var(--text-secondary)]">Chưa có liên kết tới clip hiện hành.</p>}
          <CandidateDecision key={candidate.candidateId} projectId={projectId} candidate={candidate} clips={clips}
            current={!list.isFetching && !lookup.isFetching && !refreshing} onRefresh={refresh} onSourceLost={sourceLostHandler} />
        </div>}
      </section>
    </div>
  </div>
}
