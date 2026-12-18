import React, { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../../../components/arc/button/button'
import { PageModalSlot } from '../../../components/ui/PageSubView'
import { RouteMap, type RouteGpsMarker } from '../../../components/maps/TaskRouteMap'
import { RoleCode } from '../../../types/enums'
import { getOperationalRoute, listOperationalRoutes } from '../../../api/services/operationalRouteService'
import { findVerificationInboxPoint } from '../../../api/services/operationalCaseInboxService'
import { readVerificationCase } from '../../../api/services/operationalCaseService'
import { personnelService } from '../../../api/services/personnelService'
import { compareVerificationTargets, isOperationalId, sameId, type VerificationTarget } from '../../../api/services/pm13FieldDomain'
import { pm13Field, type CrewTaskDetail, type OperationalIncident, type OperationalTiming, type Versioned } from '../../../api/services/pm13FieldService'
import { OperationalEvidence } from './OperationalEvidence'
import { OperationalError, OperationalPaging, operationalDeadline, operationalKind, operationalState, operationalTime, useOperationalCommand, useOperationalPages, type useOperationalScope } from './OperationalControls'

type Scope = ReturnType<typeof useOperationalScope>
type FollowUp = { sourceResultId: string; pointId: string; routeId: string }
const sectionClass = 'space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4'
const issues = { 'Lỗi': ['defectIds', 'defectId', 'defects'], 'Tuyến': ['routeId', 'route'], 'Điểm xác minh': ['verificationTargets'], 'Đội': ['crewId', 'newCrewId', 'crew'], 'Hạn': ['endsAt', 'schedule'], 'Chính sách': ['expectedRevisionId', 'policy'] }

function markerPoint(point: { longitude: number; latitude: number } | null | undefined): [number, number] | null {
  return point && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180 && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
    ? [point.longitude, point.latitude] : null
}

function FieldRouteMap({ coords, markers }: { coords: [number, number][]; markers: RouteGpsMarker[] }) {
  return <RouteMap singlePoint={false} coords={coords} segments={emptySegments} markers={markers}
    readOnly sourcesReady reference={null} start={null} end={null} onPick={() => {}} />
}

const emptySegments: [] = []

function useCrewOptions(value: Scope, routeId: string, enabled: boolean) {
  const [search, setSearch] = useState('')
  const [typed, setTyped] = useState('')
  const options = useOperationalPages(['pm13-assignees', ...value.scope, value.projectId, routeId, search], enabled,
    (cursor, signal) => personnelService.fetchOperationalAssignees(value.projectId, { routeId, role: 'CREW', search, cursor, limit: 20, sort: 'name' }, signal),
    row => row.userId)
  return { ...options, typed, setTyped, setSearch }
}

function Timing({ timing, overdue, fallback }: { timing?: OperationalTiming; overdue?: boolean; fallback?: string }) {
  return <div className="space-y-2 text-sm">
    <dl className="grid grid-cols-2 gap-2 md:grid-cols-3">
      <div><dt>Hạn hoàn thành</dt><dd>{operationalTime(timing?.dueAt ?? fallback)}</dd></div>
      <div><dt>Hoàn thành hiện trường</dt><dd>{operationalTime(timing?.finishedAt)}</dd></div>
      <div><dt>Đồng bộ lên máy chủ</dt><dd>{operationalTime(timing?.receivedAt)}</dd></div>
    </dl>
    <p>{overdue && !timing?.receivedAt ? 'Trễ hạn · Chưa nộp' : timing?.workLate === true ? 'Hoàn thành sau hạn' : timing?.workLate === false ? 'Hoàn thành đúng hạn' : 'Chưa xác định thời điểm hoàn thành'}</p>
    {timing?.syncLate != null && <p>{timing.syncLate ? 'Đồng bộ sau hạn' : 'Đồng bộ đúng hạn'}</p>}
    {timing?.lateReason && <p>{timing.lateReason}</p>}
  </div>
}

function Incident({ incident, task, value, refresh }: { incident: OperationalIncident; task: CrewTaskDetail; value: Scope; refresh: () => Promise<unknown> }) {
  const [reason, setReason] = useState('')
  const [decision, setDecision] = useState<'CONDITION_REPAIRED' | 'NEEDS_NORMAL'>('CONDITION_REPAIRED')
  const [severity, setSeverity] = useState('')
  const command = useOperationalCommand(value.scope)
  const request = incident.actions.includes('REQUEST_VERIFICATION')
  const conclude = incident.actions.includes('CONCLUDE')
  return <article className={sectionClass}>
    <h4 className="font-semibold">{operationalState(incident.state)}</h4>
    <p>{incident.reason}</p>
    {incident.rejectionCode && <p className="text-sm">{incident.rejectionCode}</p>}
    <p className="text-sm">{incident.beforeLockProven ? 'Đã có căn cứ trước khi tuyến bị khóa.' : 'Chưa có căn cứ trước khi tuyến bị khóa.'}</p>
    <div className="flex flex-wrap gap-2">{(incident.conditionEvidence ?? []).filter(ref => isOperationalId(ref.fileId) && isOperationalId(ref.sourceId)).map((ref, index) =>
      <OperationalEvidence key={ref.fileId + ':' + ref.sourceId} projectId={value.projectId} refValue={ref} preview={false} label={'Ảnh hiện trạng ' + (index + 1)} />)}</div>
    {!!incident.history?.length && <details><summary>Lịch sử sự cố</summary><ul>
      {incident.history.map((entry, index) => <li key={index}>{operationalTime(entry.at)} · {operationalState(entry.state)}</li>)}
    </ul></details>}
    {(request || conclude) && <form className="grid gap-2" onSubmit={event => {
      event.preventDefault()
      const input = conclude ? decision : undefined
      const level = input === 'NEEDS_NORMAL' && !incident.defectId ? severity : undefined
      void command.run(JSON.stringify([incident.incidentId, input, reason.trim(), level]),
        key => pm13Field.incident(value.projectId, task.taskId, incident, reason, key, input, level), refresh,
        conclude ? 'Đã ghi kết luận sự cố.' : 'Đã yêu cầu xác minh sự cố.')
    }}>
      {conclude && <label>Kết luận <select className="rg-input" value={decision} disabled={command.pending} onChange={event => setDecision(event.target.value as typeof decision)}>
        <option value="CONDITION_REPAIRED">Hiện trạng đã được sửa</option><option value="NEEDS_NORMAL">Cần sửa thông thường</option>
      </select></label>}
      {conclude && decision === 'NEEDS_NORMAL' && !incident.defectId && <label>Mức độ <select required className="rg-input" value={severity} disabled={command.pending} onChange={event => setSeverity(event.target.value)}>
        <option value="">Chọn mức độ</option><option value="LOW">Thấp</option><option value="MEDIUM">Trung bình</option><option value="HIGH">Cao</option>
      </select></label>}
      <label className="grid gap-1">Lý do <textarea className="rg-input" required maxLength={500} value={reason} disabled={command.pending} onChange={event => setReason(event.target.value)} /></label>
      <Button type="submit" disabled={command.pending || !reason.trim()}>{conclude ? 'Ghi kết luận' : 'Yêu cầu xác minh'}</Button>
    </form>}
    <OperationalError error={command.error} /><p role="status">{command.message}</p>
  </article>
}

function TaskActions({ view, value, expected, refresh }: {
  view: Versioned<CrewTaskDetail>; value: Scope; expected?: VerificationTarget[]; refresh: () => Promise<unknown>
}) {
  const task = view.data
  const [crewId, setCrewId] = useState('')
  const [contact, setContact] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [endsAt, setEndsAt] = useState('')
  const [deadlineReason, setDeadlineReason] = useState('')
  const command = useOperationalCommand(value.scope)
  const version = view.etag
  const assigning = task.state === 'DRAFT' && task.actions.includes('ASSIGN') && ['FIELD', 'MEASURE'].includes(task.kind)
  const offered = ['OFFERED', 'AWAITING_REPLACEMENT'].includes(task.state)
  const moving = offered && task.transferCount === 0 && task.actions.includes('REASSIGN')
  const extending = offered && task.overdue === true && task.kind !== 'NORMAL' && task.actions.includes('ADJUST_DEADLINE')
  const policy = useQuery({ queryKey: ['pm13-policy', ...value.scope, value.projectId],
    queryFn: ({ signal }) => pm13Field.policy(value.projectId, signal), enabled: assigning, retry: false })
  const locks = useQuery({ queryKey: ['pm13-route-task-lock', ...value.scope, value.projectId, task.routeId],
    queryFn: ({ signal }) => pm13Field.crewTasks(value.projectId, task.routeId, signal), enabled: assigning, retry: false })
  const options = useCrewOptions(value, task.routeId, assigning || moving)
  const choices = (options.isError ? [] : options.rows).filter(row => !moving || !sameId(row.userId, task.crewId))
  const crewSelected = choices.some(row => sameId(row.userId, crewId))
  const policyRevision = policy.data?.current?.revisionId
  const saved = task.kind === 'FIELD' ? task.verificationTargets : undefined
  const compare = task.kind === 'FIELD' ? compareVerificationTargets(expected ?? saved ?? [], saved) : []
  const heldId = locks.data?.heldByTaskId ?? task.heldByTaskId
  const blocked = isOperationalId(heldId) && !sameId(heldId, task.taskId)
  const holderCode = task.heldByTaskCode ?? locks.data?.items.find(item => sameId(heldId, item.taskId))?.taskCode
  const ready = assigning && policy.isSuccess && policy.data?.ready && isOperationalId(policyRevision) &&
    locks.isSuccess && !blocked && !compare.length && (task.kind !== 'FIELD' || confirmed)
  const changeCrew = () => {
    if (!crewSelected || !version || (assigning ? !ready || !isOperationalId(policyRevision) : !moving || !contact)) return
    void command.run(JSON.stringify([assigning ? 'assign' : 'reassign', task.taskId, crewId, version, assigning ? policyRevision : contact]),
      async (key, replay) => {
        if (!assigning || !isOperationalId(policyRevision)) return pm13Field.reassign(value.projectId, view, crewId, contact, key)
        if (!replay) {
          operationalDeadline(task.endsAt ?? '', false)
          const [currentPolicy, currentLock, currentDetail] = await Promise.all([
            policy.refetch({ throwOnError: true }), locks.refetch({ throwOnError: true }), pm13Field.task(value.projectId, task.taskId),
          ])
          if (currentDetail.etag !== version || !currentPolicy.data?.ready || !sameId(currentPolicy.data.current?.revisionId, policyRevision) ||
            !currentLock.data || (currentLock.data.heldByTaskId && !sameId(currentLock.data.heldByTaskId, task.taskId))) {
            throw new Error('Hồ sơ, chính sách hoặc khóa tuyến đã thay đổi. Hãy kiểm tra lại trước khi giao.')
          }
        }
        return pm13Field.assign(value.projectId, view, { crewId, revisionId: policyRevision, routeId: task.routeId,
          heldByTaskId: heldId, verificationTargets: expected ?? saved }, key)
      }, refresh, assigning ? 'Đã giao nhiệm vụ. Đội cần nhận việc trực tuyến.' : 'Đã chuyển nhiệm vụ sang đội mới.')
  }
  if (!assigning && !moving && !extending) return null
  return <section className={sectionClass}>
    <h3 className="font-semibold">{assigning ? 'Giao nhiệm vụ' : 'Điều phối nhiệm vụ'}</h3>
    {!version && <p role="alert">Thiếu ETag hợp lệ từ chi tiết nhiệm vụ. Hãy tải lại.</p>}
    {blocked && isOperationalId(heldId) && <p role="status">Tuyến đang có nhiệm vụ giữ khóa. <Link className="underline" to={'?' + new URLSearchParams({ projectId: value.projectId, tab: 'tasks', taskId: heldId })}>{holderCode || 'Mở nhiệm vụ giữ khóa'}</Link></p>}
    {assigning && policy.data?.ready === false && <p role="alert">Chính sách chưa phát hành đủ quy tắc{policy.data.missingCodes?.length ? ' · ' + policy.data.missingCodes.join(', ') : ''}.</p>}
    <OperationalError error={policy.error} retry={() => void policy.refetch()} />
    <OperationalError error={locks.error} retry={() => void locks.refetch()} />
    {assigning && task.kind === 'FIELD' && <div className="space-y-2">
      <h4 className="text-sm font-medium">Điểm nguồn đã lưu</h4>
      {(saved ?? []).map((target, index) => <p className="break-all text-xs" key={index}>Điểm {index + 1} · {target?.pointId}
        {'reportId' in (target ?? {}) ? ' · Phản ánh ' + (target as { reportId: string }).reportId : ' · Kết quả ' + (target as { sourceResultId?: string })?.sourceResultId}</p>)}
      {compare.length > 0 ? <div role="alert" className="text-sm">
        <p>Điểm nháp cần PM đối chiếu với nguồn trước khi giao.</p>
        <ul>{compare.map((issue, index) => <li key={index}>{issue.source === 'saved' ? 'Nháp' : 'Nguồn'} · dòng {issue.index + 1} · {{
          invalid: 'Thiếu khóa nguồn hoặc sai định dạng', duplicate: 'Trùng điểm', missing: 'Thiếu điểm trong nháp', unexpected: 'Điểm nằm ngoài nguồn',
        }[issue.kind]}</li>)}</ul>
        <Button size="sm" variant="secondary" onClick={() => void refresh()}>Tải lại nháp</Button>
      </div> : <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> Đã kiểm tra các điểm nguồn trước khi giao</label>}
    </div>}
    {(assigning || moving) && <form className="grid gap-2" onSubmit={event => { event.preventDefault(); changeCrew() }}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">Tìm đội <input className="rg-input" value={options.typed} maxLength={255} onChange={event => options.setTyped(event.target.value)} /></label>
        <Button type="button" variant="secondary" onClick={() => { setCrewId(''); options.setSearch(options.typed.trim()) }}>Tìm</Button>
      </div>
      <label>Đội nhận việc <select className="rg-input" value={crewId} disabled={command.pending || options.isError} onChange={event => setCrewId(event.target.value)}>
        <option value="">Chọn đội</option>{choices.map(row => <option value={row.userId} key={row.userId}>{row.displayName}</option>)}
      </select></label>
      {options.isPending && <p role="status">Đang tải đội đủ điều kiện…</p>}
      {options.isSuccess && !choices.length && <p role="status">Trang này chưa có đội phù hợp.</p>}
      <OperationalError error={options.error} retry={() => void options.refetch()} />
      <OperationalPaging loading={options.isFetchingNextPage} next={options.hasNextPage} more={() => void options.fetchNextPage()} />
      {moving && <label className="flex gap-2"><input type="checkbox" checked={contact} onChange={event => setContact(event.target.checked)} /> Đã liên hệ với đội cũ</label>}
      <Button type="submit" disabled={!version || !crewSelected || command.pending || (moving ? !contact : !ready)}>{moving ? 'Chuyển đội (1 lượt)' : 'Giao cho đội đã chọn'}</Button>
    </form>}
    {extending && <form className="grid gap-2" onSubmit={event => {
      event.preventDefault()
      void command.run(JSON.stringify(['deadline', task.taskId, endsAt, deadlineReason.trim(), version]),
        (key, replay) => pm13Field.adjustDeadline(value.projectId, view, operationalDeadline(endsAt, replay), deadlineReason, key),
        refresh, 'Đã điều chỉnh hạn nhiệm vụ.')
    }}>
      <label>Hạn mới (giờ Việt Nam) <input type="datetime-local" required className="rg-input" value={endsAt} onChange={event => setEndsAt(event.target.value)} /></label>
      <label className="grid gap-1">Lý do <textarea required className="rg-input" value={deadlineReason} onChange={event => setDeadlineReason(event.target.value)} /></label>
      <Button type="submit" disabled={!version || command.pending || !endsAt || !deadlineReason.trim()}>Điều chỉnh hạn</Button>
    </form>}
    <OperationalError error={command.error} fieldAliases={issues} />
    {command.message && <p role="status">{command.message}</p>}
  </section>
}

export function OperationalTask({ value, taskId, onClose }: { value: Scope; taskId: string; onClose: () => void }) {
  const client = useQueryClient()
  const location = useLocation()
  const [showMap, setShowMap] = useState(false)
  const [showPolicy, setShowPolicy] = useState(false)
  const query = useQuery({ queryKey: ['pm13-task', ...value.scope, value.projectId, taskId],
    queryFn: ({ signal }) => pm13Field.task(value.projectId, taskId, signal), retry: false })
  const task = query.isError ? undefined : query.data?.data
  const route = useQuery({ queryKey: ['pm13-field-route', ...value.scope, value.projectId, task?.routeId],
    queryFn: ({ signal }) => getOperationalRoute(value.projectId, task!.routeId, signal), enabled: !!task && showMap, retry: false })
  const revisions = useQuery({ queryKey: ['pm13-policy-revision', ...value.scope, value.projectId, task?.revisionId],
    queryFn: ({ signal }) => pm13Field.policyRevision(value.projectId, task!.revisionId!, signal), enabled: isOperationalId(task?.revisionId) && showPolicy, retry: false })
  const refresh = async () => {
    await Promise.all([query.refetch({ throwOnError: true }),
      client.invalidateQueries({ queryKey: ['pm13-tasks', ...value.scope, value.projectId] }),
      client.invalidateQueries({ queryKey: ['pm13-route-task-lock', ...value.scope, value.projectId] })])
  }
  const markers = (task?.defects ?? []).flatMap((defect, index) => {
    const point = markerPoint(defect.point)
    return point ? [{ point, label: 'Điểm ' + (index + 1), defect: true }] : []
  })
  const state = location.state as { draftTaskId?: string; projectId?: string; verificationTargets?: VerificationTarget[] } | null
  const expected = sameId(state?.draftTaskId, taskId) && sameId(state?.projectId, value.projectId) && Array.isArray(state?.verificationTargets)
    ? state.verificationTargets : undefined
  return <PageModalSlot isOpen title={task?.taskCode || 'Nhiệm vụ hiện trường'} onClose={onClose} backLabel="Về danh sách">
    <div className="space-y-4">
      {query.isPending && <p role="status">Đang tải nhiệm vụ…</p>}
      <OperationalError error={query.error} retry={() => void query.refetch()} />
      {task && <>
        <p>{operationalKind(task.kind)} · {operationalState(task.state, 'task')}</p>
        <Timing timing={task.timing} overdue={task.overdue} fallback={task.endsAt} />
        {!!task.history?.length && <details><summary>Lịch sử thời hạn và đồng bộ</summary><ul className="space-y-2">
          {task.history.map((entry, index) => <li key={index}><Timing timing={entry} /></li>)}
        </ul></details>}
        {typeof task.pendingCount === 'number' && <p>Còn {task.pendingCount} mục cần xử lý</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setShowMap(previous => !previous)}>{showMap ? 'Ẩn bản đồ' : 'Xem tuyến và vị trí'}</Button>
          {isOperationalId(task.revisionId) && <Button size="sm" variant="secondary" onClick={() => setShowPolicy(previous => !previous)}>{showPolicy ? 'Ẩn chính sách' : 'Xem chính sách đã áp dụng'}</Button>}
          <Link className="rg-btn" to={'?' + new URLSearchParams({ projectId: value.projectId, tab: 'results', taskId })}>Xem kết quả</Link>
          {task.kind === 'NORMAL' && isOperationalId(task.packageId) && <Link className="rg-btn"
            to={(value.actor?.role === RoleCode.SUPERVISOR ? '/sup' : '/pm') + '/acceptance/' + task.packageId + '?' + new URLSearchParams({ projectId: value.projectId, source: 'operations' })}>Mở đợt sửa chữa</Link>}
        </div>
        {showMap && <div>
          {route.isPending && <p role="status">Đang tải tuyến…</p>}
          <OperationalError error={route.error} retry={() => void route.refetch()} />
          {route.isSuccess && <FieldRouteMap coords={route.data.centerline} markers={markers} />}
        </div>}
        {showPolicy && <div>
          <OperationalError error={revisions.error} retry={() => void revisions.refetch()} />
          {revisions.isPending && <p role="status">Đang tải chính sách…</p>}
          {revisions.data && <p>Phiên bản {revisions.data.revisionNo ?? 'chưa có số phiên bản'} · Hiệu lực {operationalTime(revisions.data.effectiveAt)}</p>}
        </div>}
        {value.actor?.role === RoleCode.PROJECT_MANAGER && query.data && <>
          <TaskActions view={query.data} value={value} expected={expected} refresh={refresh} />
          {!!task.incidents?.length && <section className="space-y-3"><h3 className="font-semibold">Sự cố</h3>
            {task.incidents.map(incident => <Incident key={incident.incidentId} incident={incident} task={task} value={value} refresh={refresh} />)}
          </section>}
        </>}
      </>}
    </div>
  </PageModalSlot>
}

export function OperationalTaskDraft({ value }: { value: Scope }) {
  const { projectId, params, setParams } = value
  const location = useLocation()
  const routeHint = params.get('routeId') ?? ''
  const caseId = params.get('caseId')
  const reportId = params.get('reportId')
  const pointId = params.get('pointId')
  const followState = (location.state as { pm13FollowUp?: FollowUp } | null)?.pm13FollowUp
  const follow = followState && sameId(followState.sourceResultId, params.get('sourceResultId')) && sameId(followState.pointId, pointId) ? followState : undefined
  const field = !!caseId || params.get('create') === 'FIELD'
  const [routeId, setRouteId] = useState(isOperationalId(routeHint) ? routeHint : '')
  const [selected, setSelected] = useState<string[]>([])
  const [endsAt, setEndsAt] = useState('')
  const [showMap, setShowMap] = useState(false)
  const [draft, setDraft] = useState<{ taskId: string; verificationTargets: VerificationTarget[] }>()
  const command = useOperationalCommand(value.scope)
  const routes = useOperationalPages(['pm13-field-routes', ...value.scope, projectId], !field,
    (cursor, signal) => listOperationalRoutes(projectId, { cursor, limit: 20 }, signal), row => row.routeId)
  const verification = useQuery({ queryKey: ['pm13-verification-source', ...value.scope, projectId, caseId],
    queryFn: ({ signal }) => readVerificationCase(caseId!, projectId, signal),
    enabled: field && isOperationalId(caseId), retry: false })
  const source = verification.isError ? undefined : verification.data
  const sourcePoint = source?.reports.find(report => sameId(report.reportId, reportId))?.points.find(point => sameId(point.pointId, pointId))
  const queue = useQuery({
    queryKey: ['pm13-verification-target', ...value.scope, projectId, caseId, reportId, pointId],
    queryFn: async ({ signal }) => await findVerificationInboxPoint(projectId, caseId!, reportId!, pointId!, signal) ?? null,
    enabled: Boolean(sourcePoint) && source?.routeId == null && isOperationalId(caseId) && isOperationalId(reportId) && isOperationalId(pointId),
    retry: false,
  })
  const queueTarget = queue.isSuccess ? queue.data : null
  const candidate = queueTarget?.candidateRouteIds.find(id => sameId(id, routeId))
  const selectedRouteId = field ? follow?.routeId ?? source?.routeId ?? queueTarget?.routeId ?? candidate : routeId
  const routeAuthorized = isOperationalId(selectedRouteId) && (!routeHint || sameId(selectedRouteId, routeHint))
  const route = useQuery({ queryKey: ['pm13-field-route', ...value.scope, projectId, selectedRouteId],
    queryFn: ({ signal }) => getOperationalRoute(projectId, selectedRouteId!, signal), enabled: routeAuthorized, retry: false })
  const worklist = useOperationalPages(['pm13-measure-worklist', ...value.scope, projectId, selectedRouteId], !field && route.isSuccess,
    (cursor, signal) => pm13Field.worklist(projectId, selectedRouteId!, cursor, signal), row => row.defectId)
  const policy = useQuery({ queryKey: ['pm13-policy', ...value.scope, projectId],
    queryFn: ({ signal }) => pm13Field.policy(projectId, signal), enabled: route.isSuccess, retry: false })
  const target = sourcePoint && isOperationalId(caseId) && isOperationalId(reportId) && isOperationalId(pointId) &&
    routeAuthorized && route.data?.sections.some(section => sameId(section.roadSectionVersionId, sourcePoint.roadSectionVersionId))
    ? { caseId, reportId, pointId } : follow ? { sourceResultId: follow.sourceResultId, pointId: follow.pointId } : undefined
  const handleSelect = (id: string) => setSelected(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id])
  const eligible = worklist.rows.filter(row => row.state === 'VERIFIED' && row.canAssignMeasurement !== false)
  const canCreate = route.isSuccess && policy.isSuccess && policy.data.ready && isOperationalId(selectedRouteId) && Boolean(endsAt) &&
    (field ? !!target : !worklist.isError && selected.length > 0 && selected.every(id => eligible.some(row => sameId(row.defectId, id))))
  const markers = field ? (markerPoint(sourcePoint?.point) ? [{ point: markerPoint(sourcePoint?.point)!, label: 'Điểm cần xác minh', active: true }] : [])
    : worklist.rows.flatMap((item, index) => {
      const point = markerPoint(item.point)
      return point ? [{ point, label: item.defectCode || 'Điểm ' + (index + 1), active: selected.includes(item.defectId), defect: true }] : []
    })
  const close = () => setParams(new URLSearchParams({ projectId, tab: 'tasks' }))
  async function create() {
    if (!canCreate || !selectedRouteId) return
    const verificationTargets = target ? [target] : []
    const fingerprint = JSON.stringify([selectedRouteId, endsAt, selected, verificationTargets])
    await command.run(fingerprint, async (key, replay) => {
      const deadline = operationalDeadline(endsAt, replay)
      const common = { routeId: selectedRouteId!, endsAt: deadline }
      const receipt = await pm13Field.draft(projectId, target ? { ...common, kind: 'FIELD', defectIds: [], verificationTargets }
        : { ...common, kind: 'MEASURE', defectIds: selected, verificationTargets: [] }, key)
      setDraft({ taskId: receipt.taskId, verificationTargets })
      setParams(new URLSearchParams({ projectId, tab: 'tasks', taskId: receipt.taskId }), {
        state: { projectId, draftTaskId: receipt.taskId, verificationTargets },
      })
    }, () => undefined, 'Đã lưu nhiệm vụ nháp.')
  }
  return <PageModalSlot isOpen title={field ? 'Lập nhiệm vụ xác minh hiện trường' : 'Lập nhiệm vụ đo đạc'} onClose={close} backLabel="Về nhiệm vụ" preventClose={command.pending}>
    <form className="space-y-4" onSubmit={event => { event.preventDefault(); void create() }}>
      {!field && <div className="space-y-2">
        <label>Tuyến <select required className="rg-input min-w-0 max-w-full" value={routeId} onChange={event => { setRouteId(event.target.value); setSelected([]) }}>
          <option value="">Chọn tuyến</option>{routes.rows.map((row, index) => <option value={row.routeId} key={row.routeId}>
            {row.sections.map(section => section.name ?? section.code).filter(Boolean).join(' · ') || 'Tuyến ' + (index + 1)}
          </option>)}
        </select></label>
        <OperationalPaging loading={routes.isFetchingNextPage} next={routes.hasNextPage} more={() => void routes.fetchNextPage()} />
        <OperationalError error={routes.error} retry={() => void routes.refetch()} />
      </div>}
      {field && <div className={sectionClass}>
        {(verification.isFetching || queue.isFetching || route.isFetching) && <p role="status">Đang đối chiếu hồ sơ nguồn…</p>}
        {!routeHint && !source?.routeId && !queueTarget?.routeId && !!queueTarget?.candidateRouteIds.length &&
          <label>Tuyến ứng viên <select className="rg-input" value={routeId} onChange={event => setRouteId(event.target.value)}>
            <option value="">Chọn tuyến</option>
            {queueTarget.candidateRouteIds.map((id, index) => <option key={id} value={id}>Tuyến {index + 1}</option>)}
          </select></label>}
        {target ? <p>{follow ? 'Điểm xác minh lại từ kết luận hậu kiểm.' : 'Đã xác định điểm phản ánh trên tuyến hiện hành.'}</p> :
          !verification.isFetching && !queue.isFetching && !route.isFetching && <p role="alert">Chưa đối chiếu được điểm và tuyến. Mở lại từ hồ sơ nguồn để chọn đúng điểm.</p>}
        <OperationalError error={verification.error} retry={() => void verification.refetch()} />
        <OperationalError error={queue.error} retry={() => void queue.refetch()} />
      </div>}
      <OperationalError error={route.error} retry={() => void route.refetch()} />
      {route.data && <div className="space-y-2">
        <Button size="sm" variant="secondary" onClick={() => setShowMap(previous => !previous)}>{showMap ? 'Ẩn bản đồ' : 'Xem tuyến và điểm đã chọn'}</Button>
        {showMap && <FieldRouteMap coords={route.data.centerline} markers={markers} />}
      </div>}
      {!field && route.isSuccess && <fieldset className={sectionClass}>
        <legend className="font-semibold">Lỗi cần đo trên tuyến</legend>
        {worklist.isPending && <p role="status">Đang tải kho lỗi…</p>}
        {worklist.isSuccess && !eligible.length && <p role="status">Trang này chưa có lỗi đủ điều kiện đo đạc.</p>}
        {eligible.map((item, index) => <label className="flex gap-2" key={item.defectId}>
          <input type="checkbox" checked={selected.includes(item.defectId)} onChange={() => handleSelect(item.defectId)} />
          {item.defectCode || 'Lỗi ' + (index + 1)}{item.code ? ' · ' + item.code : ''}
        </label>)}
        {selected.length > 0 && <p role="status">Đã chọn {selected.length} lỗi</p>}
        <OperationalPaging loading={worklist.isFetchingNextPage} next={worklist.hasNextPage} more={() => void worklist.fetchNextPage()} />
        <OperationalError error={worklist.error} retry={() => void worklist.refetch()} />
      </fieldset>}
      {policy.data?.ready === false && <p role="alert">Chưa đủ quy tắc chính sách để lập nhiệm vụ.</p>}
      <OperationalError error={policy.error} retry={() => void policy.refetch()} />
      <label className="grid max-w-sm gap-1">Hạn hoàn thành (giờ Việt Nam)
        <input type="datetime-local" className="rg-input" value={endsAt} onChange={event => setEndsAt(event.target.value)} required />
      </label>
      <OperationalError error={command.error} fieldAliases={issues} />
      {draft && <p role="status">Đã nhận biên nhận nháp. Đang mở chi tiết nhiệm vụ để đối chiếu.</p>}
      <Button type="submit" disabled={!canCreate || command.pending}>Lưu nháp</Button>
    </form>
  </PageModalSlot>
}
