import { useState, type FormEvent } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { aiApiErrorText } from '../../../api/services/aiRunDetailService'
import { droneMissionService } from '../../../api/services/droneMissionService'
import { projectCatalogQuery } from '../../../api/services/projectQueries'
import { RgSelect } from '../../../components/ui/FormControls'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState, ErrorState, SkeletonLayout } from '../../../components/ui/StateBlocks'
import { useRecordProject } from '../../../components/layout/OfficeProject'
import { useAuthStore } from '../../../store/authStore'
import { RoleCode } from '../../../types/enums'
import { formatMissionTimestamp, missionDueRefreshDelay, missionStateLabels, operationalMissionLink } from '../drone-review/missionOperations'

const inputClass = 'min-h-10 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-[var(--foreground)]'

function MissionSearch({ initial, onSearch }: { initial: string; onSearch: (search: string) => void }) {
  const [value, setValue] = useState(initial)
  const submit = (event: FormEvent) => { event.preventDefault(); onSearch(value.trim()) }
  return <form className="flex min-w-0 flex-wrap items-end gap-2" role="search" onSubmit={submit}>
    <label className="grid min-w-0 flex-1 gap-1 text-sm">Tìm chuyến bay
      <input className={inputClass} type="search" maxLength={80} placeholder="Mã chuyến hoặc tên Operator"
        value={value} onChange={event => setValue(event.target.value)} />
    </label>
    <button type="submit" className="rg-btn">Tìm</button>
  </form>
}

export function OperationalMissionList() {
  const user = useAuthStore(state => state.user)
  const epoch = useAuthStore(state => state.authEpoch)
  const [params, setParams] = useSearchParams()
  const isPm = user?.role === RoleCode.PROJECT_MANAGER && !user.must_change_password
  const catalog = useQuery({ ...projectCatalogQuery(epoch, user?.id, user?.role), enabled: isPm, retry: false })
  const requested = params.get('projectId') ?? params.get('project') ?? ''
  const projectId = catalog.isSuccess ? requested || (catalog.data.length === 1 ? catalog.data[0].id : '') : ''
  const allowed = isPm && catalog.isSuccess && catalog.data.some(project => project.id === projectId)
  const search = (params.get('missionSearch') ?? '').trim().slice(0, 80)
  const list = useInfiniteQuery({
    queryKey: ['operational-drone-missions', epoch, user?.id, projectId, search],
    queryFn: ({ signal, pageParam }) => droneMissionService.list(projectId, search, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor ?? undefined,
    refetchInterval: query => missionDueRefreshDelay(query.state.data?.pages.flatMap(page => page.items) ?? []),
    enabled: allowed, retry: false,
  })
  useRecordProject(allowed ? projectId : undefined)
  const items = new Map(list.data?.pages.flatMap(page => page.items).map(mission => [mission.missionId, mission]))

  const update = (key: string, value: string) => setParams(previous => {
    const next = new URLSearchParams(previous)
    if (key === 'projectId') { next.delete('project'); next.delete('missionSearch') }
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  if (!isPm) return <EmptyState title="Tài khoản không có quyền mở danh sách chuyến" />
  const legacyParams = new URLSearchParams({ flightSource: 'records' })
  const createParams = new URLSearchParams({ flightSource: 'missions' })
  if (allowed) { legacyParams.set('projectId', projectId); createParams.set('projectId', projectId) }
  return <div className="min-w-0 space-y-4 pb-8">
    <PageHeader title="Chuyến bay khảo sát" actions={<>
      <Link className="rg-btn" to={'/pm/surveys?' + legacyParams}>Hồ sơ khảo sát</Link>
      <Link className="rg-btn [background:var(--cta-bg)] text-[var(--cta-fg)] hover:[background:var(--cta-hover-bg)]"
        to={'/pm/surveys/create?' + createParams}>Giao chuyến bay</Link>
    </>} filters={catalog.isSuccess && catalog.data.length > 0 ? <div className="grid gap-3 md:grid-cols-2">
      <RgSelect label="Dự án" value={allowed ? projectId : ''} placeholder="Chọn dự án"
        options={catalog.data.map(project => ({ value: project.id, label: project.name }))}
        onValueChange={value => update('projectId', value)} />
      {allowed && <MissionSearch key={JSON.stringify([projectId, search])} initial={search} onSearch={value => update('missionSearch', value)} />}
    </div> : undefined} />
    {catalog.isPending ? <SkeletonLayout variant="grid" />
      : catalog.isError ? <ErrorState message={aiApiErrorText(catalog.error)} onRetry={() => { void catalog.refetch() }} />
      : !allowed ? <EmptyState title={requested ? 'Dự án không có trong phạm vi được phép' : catalog.data.length ? 'Chọn dự án để xem chuyến bay' : 'Chưa có dự án được phân quyền'} />
      : list.isPending ? <SkeletonLayout variant="grid" />
      : list.isError && !list.isFetchNextPageError ? <ErrorState message={aiApiErrorText(list.error)} onRetry={() => { void list.refetch() }} />
      : <>
        {items.size === 0 && <EmptyState title={search ? 'Không tìm thấy chuyến phù hợp' : 'Chưa có chuyến bay'} />}
        {items.size > 0 && <ul className="space-y-2">
          {Array.from(items.values(), mission => <li key={mission.missionId} className="rg-holo-card rounded-xl p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <Link className="font-semibold text-[var(--accent-ink)] underline underline-offset-2" to={operationalMissionLink(projectId, mission.missionId)}>
                  {mission.missionCode || 'Chuyến ' + mission.missionId.slice(0, 8).toUpperCase()}
                </Link>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{mission.operatorName || 'Chưa có tên Operator'} · {mission.droneName || 'Chưa có tên Drone'}</p>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                <span className="shrink-0 whitespace-nowrap">{missionStateLabels[mission.state ?? ''] || 'Chưa rõ trạng thái'}</span>
                {mission.needsSupplement && <span className="shrink-0 whitespace-nowrap text-[var(--warning)]">Cần bổ sung</span>}
                {mission.isLate != null && <span className="shrink-0 whitespace-nowrap">{mission.isLate ? (mission.firstSubmittedAt ? 'Nộp trễ' : 'Quá hạn') : (mission.firstSubmittedAt ? 'Nộp đúng hạn' : 'Trong hạn')}</span>}
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
              {([['Đã giao', mission.assignedAt], ['Hạn nộp', mission.dueAt], ['Đã nhận', mission.acceptedAt], ['Nộp đủ lần đầu', mission.firstSubmittedAt]] as const)
                .map(([label, value]) => <div key={label}><dt className="text-[var(--text-secondary)]">{label}</dt>
                  <dd className="tabular-nums">{formatMissionTimestamp(value) ?? 'Chưa có dữ liệu'}</dd></div>)}
            </dl>
          </li>)}
        </ul>}
        {list.isFetchNextPageError && <p role="alert">{aiApiErrorText(list.error)}</p>}
        {(list.hasNextPage || list.isFetchNextPageError) && <button type="button" className="rg-btn" disabled={list.isFetching}
          onClick={() => { void list.fetchNextPage() }}>{list.isFetchingNextPage ? 'Đang tải…' : list.isFetchNextPageError ? 'Thử lại' : 'Tải thêm chuyến'}</button>}
      </>}
  </div>
}
