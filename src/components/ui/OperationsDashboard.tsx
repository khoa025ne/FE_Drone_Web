import { useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarDays } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../arc/button/button'
import { AppDialog } from './OverlayKit'
import { EmptyState, ErrorState } from './StateBlocks'
import {
  operationsProgressText,
  operationsScheduleKey,
  operationsScheduleTarget,
  operationsSummaryQuery,
  readOperationsSchedule,
  readVerifiedDefects,
  supervisorApprovalCounts,
  type OperationsProject,
} from '../../api/services/operationsDashboardService'
import { useAuthStore } from '../../store/authStore'

type Metric = {
  label: string
  value?: number | null
  destination?: string
  params?: Record<string, string>
  verifiedDefects?: true
}

const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' })
const timestamp = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  dateStyle: 'short',
  timeStyle: 'short',
})
const scheduleLabels: Record<string, string> = {
  CREW_TASK: 'Nhiệm vụ hiện trường',
  DEADLINE_CLOCK: 'Mốc xử lý',
  DRONE_MISSION: 'Chuyến bay khảo sát',
}

function formatTime(value: string) {
  const time = Date.parse(value)
  return Number.isFinite(time) ? timestamp.format(time) : 'Chưa có thời điểm'
}

function projectLabel(project: OperationsProject) {
  return [project.projectCode, project.name].filter(Boolean).join(' · ') || 'Dự án'
}

export function OperationsDashboard({ role, projectId }: { role: 'pm' | 'sup'; projectId?: string }) {
  const user = useAuthStore(state => state.user)
  const epoch = useAuthStore(state => state.authEpoch)
  const authorized = user?.role === (role === 'pm' ? 'PROJECT_MANAGER' : 'SUPERVISOR')
  if (!authorized) return null
  return <ScopedOperationsDashboard key={JSON.stringify([epoch, user.id, role, projectId])}
    role={role} projectId={projectId} epoch={epoch} actorId={user.id} actorRole={user.role} />
}

function ScopedOperationsDashboard({ role, projectId, epoch, actorId, actorRole }: {
  role: 'pm' | 'sup'; projectId?: string; epoch: number; actorId: string; actorRole: string
}) {
  const navigate = useNavigate()
  const [start, setStart] = useState(() => localDate.format(new Date()))
  const [end, setEnd] = useState(() => localDate.format(new Date(Date.now() + 7 * 86400_000)))
  const [filterProgress, setFilterProgress] = useState(false)
  const [choosing, setChoosing] = useState<Metric | null>(null)
  const [defectProject, setDefectProject] = useState<OperationsProject | null>(null)
  const from = `${start}T00:00:00+07:00`
  const to = `${end}T00:00:00+07:00`
  const datesValid = Boolean(start && end && start < end)
  const summary = useQuery(operationsSummaryQuery(epoch, actorId, actorRole, {
    projectIds: projectId ? [projectId] : undefined,
    ...(filterProgress && datesValid ? { from, to } : {}),
  }))
  const schedule = useInfiniteQuery({
    queryKey: [...operationsScheduleKey(epoch, actorId, actorRole), projectId, start, end],
    enabled: datesValid,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => readOperationsSchedule(from, to, projectId, pageParam, signal),
    getNextPageParam: (last, _pages, _cursor, allCursors) =>
      last.nextCursor && !allCursors.includes(last.nextCursor) ? last.nextCursor : undefined,
  })

  const data = summary.isError ? undefined : summary.data
  const projects = data?.projects ?? []
  const pm = data?.totals.pm
  const supervisor = data?.totals.supervisor
  const approval = supervisor ? supervisorApprovalCounts(supervisor) : undefined
  const supAwaiting = { state: 'SUBMITTED', waitingFor: 'SUPERVISOR' }
  const metrics: Metric[] = role === 'pm' && pm ? [
    { label: 'Hồ sơ đang xác minh', value: pm.verificationCases, destination: '/pm/ai-inbox', params: { history: 'ACTIVE' } },
    { label: 'Khiếm khuyết đã xác minh', value: pm.verifiedDefects, verifiedDefects: true },
    { label: 'Kết quả chờ hậu kiểm', value: pm.pendingResults, destination: '/pm/field-tasks', params: { tab: 'results', canReview: 'true' } },
    { label: 'Đợt sửa bị trả lại', value: pm.returnedPackages, destination: '/pm/proposals', params: { state: 'RETURNED' } },
  ] : role === 'sup' && supervisor ? [
    { label: 'Đợt trình lần đầu', value: approval?.newPlans, destination: '/sup/proposals', params: { ...supAwaiting, submission: 'FIRST' } },
    { label: 'Đợt trình lại', value: approval?.resubmittedPlans, destination: '/sup/proposals', params: { ...supAwaiting, submission: 'RESUBMITTED' } },
    { label: 'Gói chờ nghiệm thu', value: supervisor.pendingAcceptance, destination: '/sup/acceptance', params: { state: 'DISPATCHED', waitingFor: 'SUPERVISOR' } },
  ] : []

  const list = [...new Map((schedule.data?.pages ?? []).flatMap(page => page.items)
    .filter(row => role === 'pm' || row.sourceKind !== 'DRONE_MISSION')
    .map(row => [row.id, row])).values()]
  const visibleSchedule = !schedule.isError || schedule.isFetchNextPageError

  function showMetric(metric: Metric, project: OperationsProject) {
    setChoosing(null)
    if (metric.verifiedDefects) {
      setDefectProject(project)
    } else if (metric.destination) {
      const query = new URLSearchParams({ projectId: project.projectId, ...metric.params })
      navigate(`${metric.destination}?${query}`)
    }
  }

  function selectMetric(metric: Metric) {
    if (projects.length === 1) showMetric(metric, projects[0])
    else if (projects.length > 1) setChoosing(metric)
  }

  return (
    <section className="space-y-3" aria-label="Điều hành dự án">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold text-[var(--foreground)]">Tình hình xử lý</h2>
        {data && <time dateTime={data.asOf} className="font-mono text-xs tabular-nums text-[var(--text-muted)]">Số liệu lúc {formatTime(data.asOf)}</time>}
      </div>
      {summary.isError ? (
        <ErrorState message="Không tải được số liệu điều hành." onRetry={() => void summary.refetch()} />
      ) : summary.isPending ? (
        <p role="status" className="text-sm text-[var(--text-muted)]">Đang tải số liệu…</p>
      ) : metrics.length > 0 ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(metric => (
            <button key={metric.label} type="button" disabled={!projects.length || metric.value == null}
              className="flex min-h-16 min-w-0 items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-left hover:border-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-[var(--accent-ink)] disabled:cursor-default"
              onClick={() => selectMetric(metric)}>
              <span className="text-xs font-semibold text-[var(--text-secondary)]">{metric.label}</span>
              <span className="shrink-0 font-mono text-xl font-bold tabular-nums text-[var(--foreground)]">{metric.value ?? '—'}</span>
            </button>
          ))}
        </div>
      ) : <EmptyState embedded title="Chưa có số liệu điều hành theo vai trò" />}

      {role === 'pm' && pm && (
        <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-secondary)]">
          <div className="flex gap-2"><dt>Đội nộp đủ / đã nhận</dt><dd className="font-mono font-semibold tabular-nums">{operationsProgressText(pm.submittedCrews, pm.acceptedCrews, 'Chưa có nhiệm vụ')}</dd></div>
          <div className="flex gap-2"><dt>Chuyến đủ dữ liệu / đã giao</dt><dd className="font-mono font-semibold tabular-nums">{operationsProgressText(pm.completeMissions, pm.missions, 'Chưa có chuyến')}</dd></div>
        </dl>
      )}

      <div className="rg-holo-card space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]"><CalendarDays size={16} aria-hidden="true" /> Lịch theo hạn</h3>
          <div className="flex min-w-0 flex-wrap items-end gap-2 text-xs text-[var(--text-secondary)]">
            <DateControl label="Từ ngày" value={start} onChange={setStart} />
            <DateControl label="Đến trước ngày" value={end} onChange={setEnd} />
            {role === 'pm' && <label className="flex min-h-9 items-center gap-1.5"><input type="checkbox" checked={filterProgress} onChange={event => setFilterProgress(event.target.checked)} /> Lọc tiến độ theo ngày giao</label>}
          </div>
        </div>
        {!datesValid ? <p role="alert" className="text-xs text-[var(--danger)]">Ngày kết thúc phải sau ngày bắt đầu.</p>
          : schedule.isPending ? <p role="status" className="text-sm text-[var(--text-muted)]">Đang tải lịch…</p>
            : !visibleSchedule ? <ErrorState message="Không tải được lịch theo hạn." onRetry={() => void schedule.refetch()} />
              : list.length === 0 ? <EmptyState embedded title="Không có hạn trong khoảng đã chọn" />
                : <ul className="divide-y divide-[var(--border-subtle)]">
                  {list.map(item => {
                    const href = operationsScheduleTarget(item, role)
                    const code = item.sourceKind === 'DRONE_MISSION' ? item.missionCode : item.taskCode
                    const project = projects.find(row => row.projectId === item.projectId)
                    return <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-xs text-[var(--text-secondary)]">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--foreground)]">
                          {scheduleLabels[item.sourceKind ?? ''] || 'Hạn xử lý'}
                          {code && <span className="ml-1.5 font-mono tabular-nums">{code}</span>}
                        </div>
                        <span>{[project && projectLabel(project), item.operatorName, item.droneName].filter(Boolean).join(' · ')}</span>
                      </div>
                      <time dateTime={item.dueAt} className="font-mono tabular-nums">{formatTime(item.dueAt)}</time>
                      {href && <Link to={href} className="inline-flex items-center gap-1 font-semibold text-[var(--accent-ink)] hover:underline">Mở hồ sơ<ArrowRight size={12} aria-hidden="true" /></Link>}
                    </li>
                  })}
                </ul>}
        {datesValid && schedule.hasNextPage && <Button size="sm" variant="secondary" disabled={schedule.isFetchingNextPage} onClick={() => void schedule.fetchNextPage()}>
          {schedule.isFetchingNextPage ? 'Đang tải…' : schedule.isFetchNextPageError ? 'Thử tải thêm' : 'Tải thêm'}
        </Button>}
      </div>
      <AppDialog open={Boolean(choosing)} onOpenChange={open => { if (!open) setChoosing(null) }} title="Chọn dự án" description={choosing?.label}>
        <ul className="space-y-1">
          {choosing && projects.map(project => (
            <li key={project.projectId}>
              <Button variant="secondary" className="w-full justify-start" onClick={() => showMetric(choosing, project)}>{projectLabel(project)}</Button>
            </li>
          ))}
        </ul>
      </AppDialog>
      {defectProject && projects.some(row => row.projectId === defectProject.projectId) && (
        <VerifiedDefectDialog project={defectProject} session={[epoch, actorId, actorRole]} onClose={() => setDefectProject(null)} />
      )}
    </section>
  )
}

function DateControl({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="grid gap-1">
    {label}
    <input type="date" value={value} onChange={event => onChange(event.target.value)}
      className="min-h-9 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2 font-mono text-[var(--foreground)]" />
  </label>
}

function VerifiedDefectDialog({ project, session, onClose }: {
  project: OperationsProject
  session: [number, string | undefined, string | undefined]
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const defects = useInfiniteQuery({
    queryKey: ['operations-defects', ...session, project.projectId, 'VERIFIED', term],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ signal, pageParam }) => readVerifiedDefects(project.projectId, term, pageParam, signal),
    getNextPageParam: (last, _pages, _cursor, allCursors) =>
      last.nextCursor && !allCursors.includes(last.nextCursor) ? last.nextCursor : undefined,
  })
  const rows = [...new Map(defects.data?.pages.flatMap(page => page.items).map(row => [row.defectId, row])).values()]
  return (
    <AppDialog open onOpenChange={open => { if (!open) onClose() }} title="Khiếm khuyết đã xác minh" description={projectLabel(project)}>
      <form onSubmit={event => { event.preventDefault(); setTerm(search.trim()) }} className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 flex-1 gap-1 text-xs text-[var(--text-secondary)]">
          Mã hoặc tên khiếm khuyết
          <input value={search} onChange={event => setSearch(event.target.value)} type="search" className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm text-[var(--foreground)]" />
        </label>
        <Button type="submit" variant="secondary" size="sm">Tìm</Button>
      </form>
      {defects.isPending ? <p role="status">Đang tải khiếm khuyết…</p>
        : defects.isError && !defects.isFetchNextPageError ? <ErrorState message="Không tải được khiếm khuyết." onRetry={() => void defects.refetch()} />
          : rows.length === 0 ? <EmptyState embedded title={term ? 'Không tìm thấy khiếm khuyết phù hợp' : 'Chưa có khiếm khuyết đã xác minh'} />
            : <ul className="divide-y divide-[var(--border-subtle)]">
              {rows.map(row => <li key={row.defectId} className="flex flex-wrap justify-between gap-2 py-2 text-xs text-[var(--text-secondary)]">
                <Link to={`/pm/ai-inbox/defects/${encodeURIComponent(row.defectId)}?${new URLSearchParams({ project: project.projectId })}`}
                  state={{ from: '/pm/dashboard' }} className="text-[var(--accent-ink)] hover:underline">
                  {row.typeName || 'Khiếm khuyết'} {row.defectCode && <span className="font-mono font-semibold">{row.defectCode}</span>}
                </Link>
                {row.reportedAt && <time className="font-mono tabular-nums" dateTime={row.reportedAt}>{formatTime(row.reportedAt)}</time>}
              </li>)}
            </ul>}
      {defects.hasNextPage && <Button size="sm" variant="secondary" disabled={defects.isFetchingNextPage} onClick={() => void defects.fetchNextPage()}>
        {defects.isFetchNextPageError ? 'Thử tải thêm' : 'Tải thêm'}
      </Button>}
    </AppDialog>
  )
}
