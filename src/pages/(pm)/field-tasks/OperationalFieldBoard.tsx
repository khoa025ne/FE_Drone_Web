import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../../components/ui/PageHeader'
import { PageModalSlot } from '../../../components/ui/PageSubView'
import { Button } from '../../../components/arc/button/button'
import { RoleCode } from '../../../types/enums'
import { isOperationalId, operationalResultVisible, sameId, scopedEvidence, type EvidenceRef } from '../../../api/services/pm13FieldDomain'
import { pm13Operations, type OperationsResult, type OperationalMeasurements } from '../../../api/services/pm13OperationsService'
import { pm13Field } from '../../../api/services/pm13FieldService'
import { OperationalEvidence } from './OperationalEvidence'
import { OperationalTask, OperationalTaskDraft } from './OperationalTask'
import { PolicyRules } from '../fast-track/OperationalPolicyPanel'
import { OperationalError, OperationalPaging, OperationalProject, operationalKind, operationalState, operationalTime, useOperationalCommand, useOperationalPages, useOperationalScope } from './OperationalControls'
import { useQuery, useQueryClient } from '@tanstack/react-query'

type Scope = ReturnType<typeof useOperationalScope>

const selectClass = 'rg-input min-w-0 max-w-full'
const cardClass = 'rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4'
const statuses = ['DRAFT', 'OFFERED', 'AWAITING_REPLACEMENT', 'ACCEPTED', 'SUBMITTED', 'COMPLETED']

function Measurements({ value }: { value?: OperationalMeasurements | null }) {
  const fields = [['Dài', value?.lengthMm, 'mm'], ['Rộng', value?.widthMm, 'mm'], ['Sâu', value?.depthMm, 'mm'], ['Thể tích', value?.volumeM3, 'm³']] as const
  return <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{fields.map(([label, amount, unit]) => <div key={label}>
    <dt className="opacity-75">{label}</dt><dd>{amount == null ? 'Chưa có dữ liệu' : String(amount) + ' ' + unit}</dd>
  </div>)}</dl>
}

function Photos({ projectId, before, after, preview }: { projectId: string; before: EvidenceRef[]; after: EvidenceRef[]; preview: boolean }) {
  return <div className="grid grid-cols-2 gap-3">{[{ label: 'Ảnh trước', images: before }, { label: 'Ảnh sau', images: after }].map(({ label, images }) =>
    <section key={label} className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">{label}</h3>
      {images.length ? (preview ? images.slice(0, 1) : images).map((refValue, index) => <OperationalEvidence
        key={refValue.fileId + ':' + refValue.sourceId + ':' + index} projectId={projectId} refValue={refValue} preview={preview} label={label + ' ' + (index + 1)}
      />) : <p className="text-sm opacity-75">Chưa có ảnh được xác nhận</p>}
    </section>)}</div>
}

function PolicyRevision({ projectId, revisionId, value }: { projectId: string; revisionId: string; value: Scope }) {
  const query = useQuery({ queryKey: ['pm13-policy-revision', ...value.scope, projectId, revisionId],
    queryFn: ({ signal }) => pm13Field.policyRevision(projectId, revisionId, signal), retry: false })
  return <div>
    {query.isPending && <p role="status">Đang tải phiên bản chính sách…</p>}
    {query.isError && <OperationalError error={query.error} retry={() => void query.refetch()} />}
    {query.data && <div className="space-y-2">
      <p>Phiên bản {query.data.revisionNo ?? 'chưa có số phiên bản'} · Hiệu lực {operationalTime(query.data.effectiveAt)}</p>
      <PolicyRules content={query.data} />
    </div>}
  </div>
}

function ResultPanel({ projectId, taskId, resultId, value, onClose }: {
  projectId: string; taskId: string; resultId: string; value: Scope; onClose: () => void
}) {
  const client = useQueryClient()
  const [decision, setDecision] = useState<'ACCEPT' | 'VERIFY_AGAIN' | 'TO_NORMAL'>('ACCEPT')
  const [reason, setReason] = useState('')
  const [severity, setSeverity] = useState('')
  const [showPolicy, setShowPolicy] = useState(false)
  const [followUp, setFollowUp] = useState<{ sourceResultId: string; pointId: string; routeId: string }>()
  const query = useOperationalPages(['pm13-result-detail', ...value.scope, projectId, taskId], true,
    (cursor, signal) => pm13Field.results(projectId, taskId, cursor, signal), row => row.resultId)
  const item = query.isError ? undefined : query.rows.find(row => sameId(row.resultId, resultId) && operationalResultVisible(value.actor?.role, row))
  const command = useOperationalCommand(value.scope)
  const canReview = value.actor?.role === RoleCode.PROJECT_MANAGER && item?.canReview === true && item.state === 'PENDING_PM'
  const needsSeverity = decision === 'ACCEPT' && item != null && !isOperationalId(item.defectId)
  const submit = () => {
    if (!item || !canReview || (needsSeverity && !severity)) return
    const input = { decision, reason: reason.trim(), ...(needsSeverity ? { severity } : {}) }
    void command.run(JSON.stringify([item.resultId, item.version, input]), async key => {
      const sourceTask = decision === 'VERIFY_AGAIN' ? await pm13Field.task(projectId, taskId) : undefined
      const receipt = await pm13Field.review(projectId, item, input, key)
      if (sourceTask && isOperationalId(receipt.sourceResultId) && isOperationalId(receipt.pointId)) {
        setFollowUp({ sourceResultId: receipt.sourceResultId, pointId: receipt.pointId, routeId: sourceTask.data.routeId })
      }
    }, async () => {
      await Promise.all([query.refetch({ throwOnError: true }), client.invalidateQueries({ queryKey: ['pm13-results', ...value.scope, projectId] })])
    }, 'Đã ghi nhận kết luận hậu kiểm.')
  }
  return <PageModalSlot isOpen title={item?.resultCode || 'Kết quả hiện trường'} onClose={onClose} backLabel="Về kết quả" preventClose={command.pending}>
    <div className="space-y-4">
      {query.isPending && <p role="status">Đang tải hồ sơ…</p>}
      {query.isError && <OperationalError error={query.error} retry={() => void query.refetch()} />}
      {!item && query.isSuccess && <p role="status">{query.hasNextPage ? 'Kết quả chưa có ở các trang đã tải.' : 'Kết quả không thuộc nhiệm vụ hoặc phạm vi được phép xem.'}</p>}
      {!item && <OperationalPaging loading={query.isFetchingNextPage} next={query.hasNextPage} more={() => void query.fetchNextPage()} />}
      {item && <>
        <p>{operationalKind(item.kind)} · {operationalState(item.state)} · Nhận lúc {operationalTime(item.timing?.receivedAt)}</p>
        {item.timing && <p className="text-sm">Hạn {operationalTime(item.timing.dueAt)} · Hoàn thành {operationalTime(item.timing.finishedAt)}
          {item.timing.workLate != null ? item.timing.workLate ? ' · Hoàn thành trễ hạn' : ' · Hoàn thành đúng hạn' : ''}
          {item.timing.syncLate != null ? item.timing.syncLate ? ' · Đồng bộ trễ hạn' : ' · Đồng bộ đúng hạn' : ''}
          {item.timing.lateReason ? ' · ' + item.timing.lateReason : ''}</p>}
        <Measurements value={item.measurements} />
        <Photos projectId={projectId} before={scopedEvidence(item.before, item.evidenceRefs, false)} after={scopedEvidence(item.after, item.evidenceRefs, false)} preview={false} />
        {isOperationalId(item.revisionId) && <div className="space-y-2">
          <Button size="sm" variant="secondary" onClick={() => setShowPolicy(previous => !previous)}>{showPolicy ? 'Ẩn chính sách' : 'Xem chính sách đã áp dụng'}</Button>
          {showPolicy && <PolicyRevision projectId={projectId} revisionId={item.revisionId} value={value} />}
        </div>}
        {canReview && <form className={cardClass + ' grid gap-3'} onSubmit={event => { event.preventDefault(); submit() }}>
          <h3 className="font-semibold">Kết luận hậu kiểm</h3>
          <label>Kết luận <select className={selectClass} value={decision} disabled={command.pending} onChange={event => setDecision(event.target.value as typeof decision)}>
            <option value="ACCEPT">Chấp nhận</option><option value="VERIFY_AGAIN">Xác minh lại</option>
            {item.kind === 'FAST_TRACK' && <option value="TO_NORMAL">Chuyển sửa thông thường</option>}
          </select></label>
          {needsSeverity && <label>Mức độ <select className={selectClass} disabled={command.pending} value={severity} onChange={event => setSeverity(event.target.value)}>
            <option value="">Chọn mức độ</option><option value="LOW">Thấp</option><option value="MEDIUM">Trung bình</option><option value="HIGH">Cao</option>
          </select></label>}
          <label className="grid gap-1">Lý do <textarea className="rg-input" required maxLength={500} disabled={command.pending} value={reason} onChange={event => setReason(event.target.value)} /></label>
          <Button type="submit" disabled={command.pending || !reason.trim() || (needsSeverity && !severity)}>Gửi kết luận</Button>
        </form>}
      </>}
      <OperationalError error={command.error} fieldAliases={{ 'Kết luận': ['decision'], 'Mức độ': ['severity'], 'Lý do': ['reason'] }} />
      {command.message && <p role="status">{command.message}</p>}
      {followUp && <Link className="rg-btn" state={{ pm13FollowUp: followUp }}
        to={'?' + new URLSearchParams({ projectId, tab: 'tasks', create: 'FIELD', ...followUp })}>Lập nhiệm vụ xác minh lại</Link>}
    </div>
  </PageModalSlot>
}

function Tasks({ value, search }: { value: Scope; search: string }) {
  const { projectId, params, setParams, scope, actor } = value
  const [filter, setFilter] = useState('')
  const taskId = params.get('taskId')
  const routeId = params.get('routeId')
  const query = useOperationalPages(['pm13-tasks', ...scope, projectId, filter, routeId, search], !!projectId && !taskId,
    (cursor, signal) => pm13Operations.tasks(projectId, { cursor, state: filter || undefined, routeId: isOperationalId(routeId) ? routeId : undefined, search }, signal),
    item => item.taskId)
  const showDraft = !taskId && actor?.role === RoleCode.PROJECT_MANAGER && (params.has('caseId') || params.get('create') === 'MEASURE' || params.get('create') === 'FIELD')
  const patch = (record: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, item] of Object.entries(record)) item === null ? next.delete(key) : next.set(key, item)
    setParams(next)
  }
  if (taskId && params.get('create') !== 'FIELD') {
    if (!isOperationalId(taskId)) return <p role="alert">Định danh nhiệm vụ trong liên kết không hợp lệ.</p>
    return <OperationalTask key={taskId} value={value} taskId={taskId} onClose={() => patch({ taskId: null })} />
  }
  if (showDraft || (taskId && actor?.role === RoleCode.PROJECT_MANAGER && params.get('create') === 'FIELD')) return <OperationalTaskDraft value={value} />
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label>Trạng thái <select className={selectClass} value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">Tất cả</option>{statuses.map(state => <option key={state} value={state}>{operationalState(state, 'task')}</option>)}
      </select></label>
      {actor?.role === RoleCode.PROJECT_MANAGER && <Button onClick={() => patch({ create: 'MEASURE' })}>Lập nhiệm vụ đo đạc</Button>}
    </div>
    {query.isPending && <p role="status">Đang tải nhiệm vụ…</p>}
    {query.isError && <OperationalError error={query.error} retry={() => void query.refetch()} />}
    {query.isSuccess && !query.rows.length && <p role="status">{filter || search ? 'Không có nhiệm vụ phù hợp.' : 'Chưa có nhiệm vụ trong dự án.'}</p>}
    <div className="grid gap-3 md:grid-cols-2">
      {query.rows.map(item => <article key={item.taskId} className={cardClass + ' space-y-2'}>
        <h3 className="font-semibold">{item.taskCode || operationalKind(item.kind)}</h3>
        <p className="text-sm">{operationalKind(item.kind)} · {operationalState(item.state, 'task')}</p>
        <p className="text-sm">{item.crewName || 'Chưa có đội được công bố'} · Hạn {operationalTime(item.dueAt)}</p>
        <Button size="sm" variant="secondary" onClick={() => patch({ taskId: item.taskId })}>Mở nhiệm vụ</Button>
      </article>)}
    </div>
    <OperationalPaging loading={query.isFetchingNextPage} next={query.hasNextPage} more={() => void query.fetchNextPage()} />
  </section>
}

function Results({ value, search }: { value: Scope; search: string }) {
  const { projectId, params, setParams, scope, actor } = value
  const taskId = params.get('taskId')
  const resultId = params.get('resultId')
  const defectId = params.get('defectId')
  const routeId = params.get('routeId')
  const reviewOnly = actor?.role === RoleCode.PROJECT_MANAGER && params.get('canReview') === 'true'
  const supervisor = actor?.role === RoleCode.SUPERVISOR
  const kind = supervisor || params.get('kind') === 'FAST_TRACK' ? 'FAST_TRACK' : undefined
  const direct = isOperationalId(taskId) && isOperationalId(resultId)
  const query = useOperationalPages(['pm13-results', ...scope, projectId, kind, reviewOnly, taskId, defectId, routeId, search], !!projectId && !direct,
    (cursor, signal) => pm13Operations.results(projectId, { cursor, search, kind, canReview: supervisor ? false : reviewOnly || undefined,
      taskId: isOperationalId(taskId) ? taskId : undefined, defectId: isOperationalId(defectId) ? defectId : undefined,
      routeId: isOperationalId(routeId) ? routeId : undefined }, signal), row => row.resultId)
  const rows = (query.isError ? [] : query.rows).filter(item =>
    operationalResultVisible(actor?.role, item) && (!kind || item.kind === kind) && (!reviewOnly || item.canReview))
  const setSelection = (item?: OperationsResult) => {
    const next = new URLSearchParams(params)
    if (item) { next.set('taskId', item.taskId); next.set('resultId', item.resultId) }
    else { next.delete('resultId'); next.delete('taskId') }
    setParams(next)
  }
  const selected = direct ? { taskId, resultId } : rows.find(row => sameId(row.resultId, resultId))
  return <>
    {!direct && <section className="space-y-3">
      {actor?.role === RoleCode.PROJECT_MANAGER && <label className="flex items-center gap-2">
        <input type="checkbox" checked={reviewOnly} onChange={event => {
          const next = new URLSearchParams(params)
          if (event.target.checked) next.set('canReview', 'true')
          else next.delete('canReview')
          setParams(next)
        }} /> Chờ hậu kiểm
      </label>}
      {query.isPending && <p role="status">Đang tải kết quả…</p>}
      {query.isError && <OperationalError error={query.error} retry={() => void query.refetch()} />}
      {query.isSuccess && !rows.length && <p role="status">{search || reviewOnly ? 'Trang này không có kết quả phù hợp.' : 'Trang này chưa có kết quả được phép xem.'}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map(item => <article key={item.resultId} className={cardClass + ' space-y-3'}>
          <h3 className="font-semibold">{item.resultCode || 'Kết quả hiện trường'}</h3>
          <p className="text-sm">{operationalKind(item.kind)} · {operationalState(item.state)} · {operationalTime(item.receivedAt)}</p>
          {item.crewName && <p className="text-sm">{item.crewName}</p>}
          <Measurements value={item.measurements} />
          <Photos projectId={projectId} before={scopedEvidence(item.before, item.evidenceRefs)} after={scopedEvidence(item.after, item.evidenceRefs)} preview />
          <Button size="sm" variant="secondary" onClick={() => setSelection(item)}>Mở kết quả</Button>
        </article>)}
      </div>
      <OperationalPaging loading={query.isFetchingNextPage} next={query.hasNextPage} more={() => void query.fetchNextPage()} />
    </section>}
    {selected && <ResultPanel key={selected.resultId} {...selected} projectId={projectId} value={value} onClose={() => setSelection()} />}
  </>
}

export function OperationalFieldBoard({ initialTab = 'tasks', syncView = false }: { initialTab?: 'tasks' | 'results'; syncView?: boolean } = {}) {
  const value = useOperationalScope()
  const { projectId, params, setParams, scope } = value
  const results = (params.get('tab') ?? initialTab) === 'results'
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(input.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [input])
  const legacyParams = new URLSearchParams(projectId ? { projectId } : {})
  const showSearch = !params.has('taskId') && !params.has('resultId') && !params.has('create') && !params.has('caseId')
  return <div className="space-y-4">
    <PageHeader title={syncView ? 'Theo dõi đồng bộ hiện trường' : 'Công việc hiện trường'} />
    <nav className="flex flex-wrap gap-2" aria-label="Công việc hiện trường">
      {['tasks', 'results'].map(tab => <Button key={tab} variant={results === (tab === 'results') ? 'primary' : 'secondary'} aria-current={results === (tab === 'results') ? 'page' : undefined}
        onClick={() => setParams(new URLSearchParams({ ...(projectId ? { projectId } : {}), tab }))}>
        {tab === 'tasks' ? 'Nhiệm vụ' : 'Kết quả'}
      </Button>)}
      <Link className="rg-btn" to={syncView
        ? `${value.actor?.role === RoleCode.SUPERVISOR ? '/sup' : '/pm'}/offline?${legacyParams}`
        : '?' + legacyParams}>{syncView ? 'Thiết bị ngoại tuyến' : 'Quan sát và hồ sơ trước đây'}</Link>
    </nav>
    <OperationalProject value={value} />
    {projectId && showSearch && <label className="grid max-w-sm gap-1 text-sm">Tìm theo mã
      <input className="rg-input" value={input} maxLength={255} onChange={event => setInput(event.target.value)} />
    </label>}
    {projectId && (results ? <Results key={JSON.stringify([...scope, projectId, 'results'])} value={value} search={search} />
      : <Tasks key={JSON.stringify([...scope, projectId, 'tasks'])} value={value} search={search} />)}
  </div>
}
