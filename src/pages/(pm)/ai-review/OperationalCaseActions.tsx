import { useRef, useState } from 'react'
import { Compass, Plane } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/arc/button/button'
import { useBlobUrl } from '../../../hooks/useBlobUrl'
import { useAuthStore } from '../../../store/authStore'
import { resetCaseReportMembership } from '../../../api/services/caseReportQueries'
import { defectTypeCatalog } from '../../../api/services/defectTypeCatalog'
import { findVerificationInboxPoint } from '../../../api/services/operationalCaseInboxService'
import { projectEffectiveDay } from '../../../api/services/projectCatalog'
import type { RoutingCandidate } from '../../../api/services/routingMapService'
import {
  concludeOperationalCase, decideVerificationSource, readCaseDefectDensity, readCaseDefectWorklist, readRoutingCase,
  readRoutingPhoto, readVerificationCase, requestRoutingSupplement, routeCase, type RoutingCase,
} from '../../../api/services/operationalCaseService'
import { OperationalEvidence } from '../field-tasks/OperationalEvidence'
import { useCaseNavigationState } from './CaseNavigationGuard'
import { caseIntakeError } from './useCaseIntake'
import { formatRoutingMissingReason } from './drawerPresentation'
import type { TriageCase } from './types'

function useVersionedAction(caseId: string, onChange?: () => void) {
  const epoch = useAuthStore(state => state.authEpoch)
  const client = useQueryClient()
  const command = useRef<{ intent: string; key: string } | null>(null)
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['operational-case-detail', epoch, caseId] })
    void client.resetQueries({ queryKey: ['operational-case-inbox', epoch] })
  }
  const run = async (intent: unknown[], action: (key: string) => Promise<void>, message: string, exit = false) => {
    if (running.current) return
    const fingerprint = JSON.stringify(intent)
    if (command.current && command.current.intent !== fingerprint) {
      setError('Yêu cầu trước chưa rõ kết quả. Thử lại cùng lựa chọn để đối chiếu.')
      return
    }
    command.current ??= { intent: fingerprint, key: crypto.randomUUID() }
    running.current = true
    setBusy(true)
    setError('')
    setDone('')
    try {
      await action(command.current.key)
      command.current = null
      if (useAuthStore.getState().authEpoch !== epoch) return
      setDone(message)
      if (exit) {
        void resetCaseReportMembership(client, epoch, [caseId])
        onChange?.()
      }
      refresh()
    } catch (error) {
      if (useAuthStore.getState().authEpoch !== epoch) return
      const status = (error as { response?: { status?: number } })?.response?.status
      if (status && status < 500) command.current = null
      if (status === 409 || status === 412) refresh()
      setError(caseIntakeError(error))
    } finally {
      running.current = false
      if (useAuthStore.getState().authEpoch === epoch) setBusy(false)
    }
  }
  return { run, busy, error, done }
}

function RoutingPhoto({ row, fileId }: { row: RoutingCase; fileId: string }) {
  const epoch = useAuthStore(state => state.authEpoch)
  const photo = useQuery({
    queryKey: ['case-report-photo', epoch, row.caseId, row.reportId, 'routing', row.version, fileId],
    queryFn: ({ signal }) => readRoutingPhoto(row, fileId, signal),
    gcTime: 0, staleTime: 0, meta: { image: true },
  })
  const url = useBlobUrl(photo.isError ? undefined : photo.data)
  return url ? <img src={url} alt="Ảnh nguồn phản ánh" className="max-h-80 max-w-full rounded-md object-contain" />
    : photo.isPending ? <p role="status">Đang tải ảnh nguồn…</p>
      : <p role="alert">{caseIntakeError(photo.error)} <button type="button" className="underline" onClick={() => { void photo.refetch() }}>Thử lại ảnh</button></p>
}

function RoutingActions({ selectedCase, reportId, routeNames, onChange }: {
  selectedCase: TriageCase; reportId: string; routeNames?: RoutingCandidate[]; onChange?: () => void
}) {
  const epoch = useAuthStore(state => state.authEpoch)
  const routing = useQuery({
    queryKey: ['operational-case-detail', epoch, selectedCase.id, 'routing', reportId, selectedCase.version],
    queryFn: ({ signal }) => readRoutingCase(selectedCase.id, reportId, signal),
  })
  const [candidateKey, setCandidateKey] = useState('')
  const [reasonCode, setReasonCode] = useState('')
  const [message, setMessage] = useState('')
  const [fileId, setFileId] = useState('')
  const action = useVersionedAction(selectedCase.id, onChange)
  useCaseNavigationState(!!(message || reasonCode || candidateKey) && !action.done, action.busy, reportId)
  const row = routing.data
  if (routing.isError) return <p role="alert">{caseIntakeError(routing.error)} <button type="button" className="underline" onClick={() => { void routing.refetch() }}>Tải lại điều phối</button></p>
  if (!row) return <p role="status">Đang đọc phương án điều phối…</p>
  const routeKey = (candidate: RoutingCase['candidates'][number]) => `${candidate.projectId}:${candidate.routeId}`
  const candidate = row.candidates.find(item => routeKey(item) === candidateKey && item.eligible)
  const disabled = action.busy || routing.isFetching || !!action.done || selectedCase.case_status !== 'UNASSIGNED' || !!selectedCase.project_id
  return <section className="rg-holo-card min-w-0 p-4 space-y-3 text-sm" aria-label="Điều phối phản ánh">
    <h2 className="font-semibold">Điều phối {row.reportCode || 'phản ánh'}</h2>
    <p>{row.point?.latitude != null && row.point.longitude != null ? `Vị trí nguồn ${row.point.latitude}, ${row.point.longitude}` : 'Cần bổ sung tọa độ nguồn.'}</p>
    {row.photoFileIds.length > 0 && <label className="block">Ảnh nguồn
      <select className="rg-input ml-2" value={fileId} onChange={event => setFileId(event.target.value)}>
        <option value="">Chọn ảnh</option>
        {row.photoFileIds.map((id, index) => <option key={id} value={id}>Ảnh {index + 1}</option>)}
      </select>
    </label>}
    {row.photoFileIds.includes(fileId) && <RoutingPhoto row={row} fileId={fileId} />}
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault()
      if (candidate && !disabled) void action.run(['route', row.etag, row.evaluationVersion, candidateKey],
        key => routeCase(row, candidate.projectId, candidate.routeId, key), 'Đã điều phối hồ sơ.', true)
    }}>
      <label>Tuyến đủ điều kiện
        <select className="rg-input ml-2" value={candidateKey} disabled={disabled} onChange={event => setCandidateKey(event.target.value)}>
          <option value="">Chọn tuyến</option>
          {row.candidates.map((item, index) => {
            const label = routeNames?.find(({ route }) => route.projectId === item.projectId && route.routeVersionId === item.routeId)?.route
            return <option key={routeKey(item)} value={routeKey(item)} disabled={!item.eligible}>
              {label ? `${label.roadSectionName || label.roadSectionCode} · ${label.projectName}` : `Tuyến ${index + 1}`}
              {item.centerlineDistanceM != null ? ` · ${item.centerlineDistanceM.toLocaleString('vi-VN')} m` : ''}
              {!item.eligible ? ' · Chưa đủ điều kiện' : ''}
            </option>
          })}
        </select>
      </label>
      <Button type="submit" size="sm" disabled={disabled || !candidate}>Xác nhận điều phối</Button>
    </form>
    <form className="grid gap-2" onSubmit={event => {
      event.preventDefault()
      if (!disabled) void action.run(['supplement', row.etag, reasonCode.trim(), message.trim()],
        key => requestRoutingSupplement(row, reasonCode, message, key), 'Đã yêu cầu bổ sung phản ánh.', true)
    }}>
      <label>Mã lý do bổ sung <input className="rg-input ml-2" value={reasonCode} placeholder="OUTSIDE_ROUTE" required disabled={disabled} onChange={event => setReasonCode(event.target.value)} /></label>
      <label>Nội dung gửi người phản ánh <textarea className="rg-input mt-1 block w-full" value={message} required disabled={disabled} onChange={event => setMessage(event.target.value)} /></label>
      <Button type="submit" variant="secondary" size="sm" disabled={disabled || !reasonCode.trim() || !message.trim()}>Gửi yêu cầu bổ sung</Button>
    </form>
    {action.error && <p role="alert" className="text-[var(--danger)]">{action.error}</p>}
    {action.done && <p role="status">{action.done}</p>}
  </section>
}

const outcomes = { CONFIRMED: 'Xác nhận có hư hỏng', NO_DEFECT: 'Không có hư hỏng', NEEDS_EVIDENCE: 'Cần bổ sung bằng chứng' }

function VerificationActions({ selectedCase, reportId, pointId, onChange }: {
  selectedCase: TriageCase; reportId: string; pointId: string; onChange?: () => void
}) {
  const epoch = useAuthStore(state => state.authEpoch)
  const projectId = selectedCase.project_id
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const { state: navigation } = useLocation()
  const verification = useQuery({
    queryKey: ['operational-case-detail', epoch, selectedCase.id, 'verification', projectId, selectedCase.version],
    queryFn: ({ signal }) => readVerificationCase(selectedCase.id, projectId, signal),
  })
  const row = verification.isError ? undefined : verification.data
  const report = row?.reports.find(item => item.reportId === reportId)
  const point = pointId ? report?.points.find(item => item.pointId === pointId) : report?.points[0]
  const activePointId = point?.pointId ?? ''
  const queue = useQuery({
    queryKey: ['operational-case-detail', epoch, selectedCase.id, 'target', projectId, reportId, activePointId],
    queryFn: async ({ signal }) => await findVerificationInboxPoint(projectId, selectedCase.id, reportId, activePointId, signal) ?? null,
    enabled: !!row && !row.routeId && !!point,
  })
  const target = queue.isError ? undefined : queue.data
  const [routeChoice, setRouteChoice] = useState('')
  const candidates = target?.candidateRouteIds ?? []
  const routeId = row?.routeId || target?.routeId || (candidates.includes(routeChoice) ? routeChoice : '')
  const [cursor, setCursor] = useState<string>()
  const [sourceAction, setSourceAction] = useState<'LINK' | 'CREATE' | 'SPLIT'>('LINK')
  const [defectId, setDefectId] = useState('')
  const [defectTypeCode, setDefectTypeCode] = useState('')
  const [severity, setSeverity] = useState('')
  const [sourceReason, setSourceReason] = useState('')
  const [reason, setReason] = useState('')
  const canUseSource = !!routeId && selectedCase.verification_method === 'FIELD' && !!point?.resultId && !!point.evidenceRefs.length
  const worklist = useQuery({
    queryKey: ['operational-case-detail', epoch, selectedCase.id, 'worklist', projectId, routeId, cursor],
    queryFn: ({ signal }) => readCaseDefectWorklist(projectId, routeId, cursor, signal),
    enabled: canUseSource,
  })
  const work = worklist.isError ? undefined : worklist.data
  const linked = !!point && (point.defectIds.length > 0 || !!work?.items.some(item => item.sourceIds.includes(point.pointId)))
  const sourceKind: 'LINK' | 'CREATE' | 'SPLIT' = linked ? 'SPLIT' : sourceAction === 'SPLIT' ? 'LINK' : sourceAction
  const catalog = useQuery({
    queryKey: ['ai-defect-type-catalog', epoch], queryFn: ({ signal }) => defectTypeCatalog.read(signal),
    enabled: canUseSource && sourceKind !== 'LINK',
  })
  const today = Date.now()
  const from = projectEffectiveDay(today - 29 * 86_400_000)
  const to = projectEffectiveDay(today + 86_400_000)
  const density = useQuery({
    queryKey: ['operational-case-detail', epoch, selectedCase.id, 'density', projectId, routeId, from, to],
    queryFn: ({ signal }) => readCaseDefectDensity(projectId, routeId, from, to, signal),
    enabled: canUseSource,
  })
  const action = useVersionedAction(selectedCase.id, onChange)
  useCaseNavigationState(!!(sourceReason || reason), action.busy, reportId, true)
  if (!row) return verification.isError
    ? <p role="alert">{caseIntakeError(verification.error)} <button type="button" className="underline" onClick={() => { void verification.refetch() }}>Tải lại xác minh</button></p>
    : <p role="status">Đang tải kết quả xác minh…</p>
  const reviewParams = new URLSearchParams({ projectId, routeId, caseId: row.caseId, reportId, pointId: activePointId })
  const field = new URLSearchParams(reviewParams)
  field.set('tab', 'tasks')
  const survey = new URLSearchParams(reviewParams)
  survey.set('flightSource', 'missions')
  const editable = params.get('historyPoint') !== '1' && params.get('history') !== 'HISTORICAL' &&
    !action.busy && !verification.isFetching && ['OPEN', 'AWAITING_EVIDENCE'].includes(selectedCase.case_status ?? '')
  const canSaveSource = editable && !queue.isFetching && !worklist.isFetching && !!work && !!sourceReason.trim() &&
    (sourceKind === 'LINK' ? work.items.some(item => item.defectId === defectId && !item.sourceIds.includes(activePointId))
      : !!severity && !!catalog.data?.some(type => type.code === defectTypeCode))
  return <section aria-label="Xác minh hồ sơ" className="rg-holo-card min-w-0 p-4 space-y-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Xác minh {report?.reportCode || 'phản ánh'}</h2>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs tabular-nums">
        <span><strong>{row.readyPoints}/{row.totalPoints}</strong> điểm sẵn sàng</span>
        <span><strong>{new Set(row.defectIds).size}</strong> khiếm khuyết</span>
      </div>
    </div>
    {report && report.points.length > 0 && <label>Điểm xác minh <select className="rg-input" value={activePointId}
      disabled={action.busy} onChange={event => {
        const next = new URLSearchParams(params)
        next.set('pointId', event.target.value)
        setParams(next, { replace: true, state: navigation })
      }}>
      {!point && <option value="">Chọn điểm xác minh</option>}
      {report.points.map((item, index) => <option key={item.pointId} value={item.pointId}>Điểm {index + 1}{item.ready ? ' · Sẵn sàng' : ''}</option>)}
    </select></label>}
    {!point && <p role="alert">Chưa xác nhận được điểm thuộc phản ánh đã chọn.</p>}
    {point && !point.ready && <p>{point.reason || formatRoutingMissingReason(point.missingReason ?? '') || 'Điểm đang chờ nguồn xác minh.'}</p>}
    {!!point && point.evidenceRefs.length === 0 && <p>Điểm chưa có bằng chứng xác minh.</p>}
    {point && point.evidenceRefs.map((ref, index) => <OperationalEvidence key={ref.evidenceId} projectId={projectId} refValue={ref} label={`Ảnh xác minh ${index + 1}`} preview={false} />)}
    {!row.routeId && !target?.routeId && candidates.length > 0 && <label>Tuyến ứng viên <select className="rg-input" value={routeChoice} disabled={action.busy || queue.isFetching}
      onChange={event => { setRouteChoice(event.target.value); setCursor(undefined); setDefectId('') }}>
      <option value="">Chọn tuyến</option>
      {candidates.map((id, index) => <option key={id} value={id}>Tuyến {index + 1}</option>)}
    </select></label>}
    {point && !routeId && candidates.length === 0 && <p role="status">{queue.isError ? caseIntakeError(queue.error) : 'Chưa xác nhận được tuyến của điểm.'}</p>}
    {point && routeId && !point.ready && editable && <div className="flex flex-wrap items-center gap-2">
      <Link className="rg-btn text-xs" to={`/pm/field-tasks?${field}`}>
        <Compass className="size-3.5 shrink-0" aria-hidden="true" /> Giao xác minh hiện trường
      </Link>
      <Link className="rg-btn text-xs" to={`/pm/surveys/create?${survey}`}>
        <Plane className="size-3.5 shrink-0" aria-hidden="true" /> Lập chuyến Drone
      </Link>
    </div>}
    {canUseSource && <form className="grid gap-2" onSubmit={event => {
      event.preventDefault()
      if (!canSaveSource || !point || !work) return
      const input = { action: sourceKind, targetDefectId: sourceKind === 'LINK' ? defectId : null, reason: sourceReason.trim(),
        ...(sourceKind !== 'LINK' ? { classification: { defectTypeCode, severity } } : {}) }
      void action.run(['source', routeId, point.pointId, work.etag, input], async key => {
        await decideVerificationSource(row, point, routeId, work, input, key)
        void resetCaseReportMembership(client, epoch, [row.caseId])
        void client.invalidateQueries({ queryKey: ['operations-defects', epoch] })
        setSourceReason('')
      }, 'Đã ghi nhận nguồn xác minh.')
    }}>
      <h3 className="font-semibold">Ghi nhận nguồn tại điểm</h3>
      {density.data && !density.isError && <p>{density.data.distinctCount} khiếm khuyết xác minh trên tuyến trong 30 ngày gần đây</p>}
      {density.isError && <p role="status" className="text-[var(--rg-text-muted)]">Chưa đọc được thống kê mật độ tuyến. <button type="button" className="underline" onClick={() => { void density.refetch() }}>Tải lại</button></p>}
      {worklist.isError && <p role="alert">{caseIntakeError(worklist.error)} <button type="button" className="underline" onClick={() => { void worklist.refetch() }}>Tải lại kho lỗi</button></p>}
      <label>Hành động <select className="rg-input" value={sourceKind} onChange={event => setSourceAction(event.target.value as typeof sourceAction)}>
        {linked ? <option value="SPLIT">Tách nguồn đã gắn</option> : <>
          <option value="LINK">Gắn lỗi hiện có</option><option value="CREATE">Tạo lỗi tại điểm</option>
        </>}
      </select></label>
      {sourceKind === 'LINK' ? <>
        <label>Khiếm khuyết đích <select className="rg-input" value={defectId} onChange={event => setDefectId(event.target.value)}>
          <option value="">Chọn khiếm khuyết</option>
          {work?.items.map((item, index) => <option key={item.defectId} value={item.defectId}>{item.defectCode || item.code || `Khiếm khuyết ${index + 1}`}</option>)}
        </select></label>
        {(cursor || work?.nextCursor) && <div className="flex gap-2">
          {cursor && <button type="button" className="rg-btn" onClick={() => { setCursor(undefined); setDefectId('') }}>Trang đầu</button>}
          {work?.nextCursor && work.nextCursor !== cursor && <button type="button" className="rg-btn" onClick={() => { setCursor(work.nextCursor ?? undefined); setDefectId('') }}>Trang tiếp</button>}
        </div>}
      </> : <>
        {catalog.isError && <p role="alert">Không đọc được danh mục loại lỗi. <button type="button" className="underline" onClick={() => { void catalog.refetch() }}>Thử lại</button></p>}
        <label>Loại lỗi <select className="rg-input" value={defectTypeCode} onChange={event => setDefectTypeCode(event.target.value)}>
          <option value="">Chọn loại lỗi</option>
          {catalog.data?.map(type => <option key={type.code} value={type.code}>{type.code}</option>)}
        </select></label>
        <label>Mức độ <select className="rg-input" value={severity} onChange={event => setSeverity(event.target.value)}>
          <option value="">Chọn mức độ</option>
          <option value="LOW">Thấp</option><option value="MEDIUM">Trung bình</option><option value="HIGH">Cao</option><option value="CRITICAL">Nghiêm trọng</option>
        </select></label>
      </>}
      <label>Lý do ghi nhận <input className="rg-input" value={sourceReason} onChange={event => setSourceReason(event.target.value)} required /></label>
      <Button type="submit" variant="secondary" size="sm" disabled={!canSaveSource}>Lưu ghi nhận nguồn</Button>
    </form>}
    {point && <form className="grid gap-2" onSubmit={event => {
      event.preventDefault()
      if (editable) void action.run(['conclude', row.etag, row.suggestedOutcome, reason.trim()],
        key => concludeOperationalCase(row, reason, key), 'Đã lưu kết luận hồ sơ.', true)
    }}>
      <p>Kết luận đề xuất · {outcomes[row.suggestedOutcome]}</p>
      <label>Lý do kết luận <input className="rg-input" value={reason} required onChange={event => setReason(event.target.value)} /></label>
      <Button type="submit" size="sm" disabled={!editable || !reason.trim() || !row.ready && row.suggestedOutcome !== 'NEEDS_EVIDENCE'}>Lưu kết luận</Button>
    </form>}
    {action.error && <p role="alert" className="text-[var(--danger)]">{action.error}</p>}
    {action.done && <p role="status">{action.done}</p>}
  </section>
}

export function OperationalCaseActions({ selectedCase, supervisor, routeNames, onChange }: {
  selectedCase: TriageCase; supervisor: boolean; routeNames?: RoutingCandidate[]; onChange?: () => void
}) {
  const [params] = useSearchParams()
  const epoch = useAuthStore(state => state.authEpoch)
  const reportId = params.get('reportId')
  const pointId = params.get('pointId') ?? ''
  if (!reportId || params.get('view') === 'catalog') return null
  const key = JSON.stringify([epoch, selectedCase.id, reportId, pointId])
  return supervisor
    ? <RoutingActions key={key} selectedCase={selectedCase} reportId={reportId} routeNames={routeNames} onChange={onChange} />
    : !!selectedCase.project_id && <VerificationActions key={key} selectedCase={selectedCase} reportId={reportId} pointId={pointId} onChange={onChange} />
}
