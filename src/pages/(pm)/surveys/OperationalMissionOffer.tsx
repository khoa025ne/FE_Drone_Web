import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { aiApiErrorText } from '../../../api/services/aiRunDetailService'
import { droneMissionService, type MissionOffer } from '../../../api/services/droneMissionService'
import { findVerificationInboxPoint } from '../../../api/services/operationalCaseInboxService'
import { readVerificationCase } from '../../../api/services/operationalCaseService'
import { getOperationalRoute, listOperationalRoutes, type OperationalRoute } from '../../../api/services/operationalRouteService'
import { personnelService } from '../../../api/services/personnelService'
import { projectCatalogQuery } from '../../../api/services/projectQueries'
import { useRecordProject } from '../../../components/layout/OfficeProject'
import { RgSelect } from '../../../components/ui/FormControls'
import { PageHeader } from '../../../components/ui/PageHeader'
import { EmptyState, ErrorState, SkeletonLayout } from '../../../components/ui/StateBlocks'
import { useAuthStore } from '../../../store/authStore'
import { RoleCode } from '../../../types/enums'
import { truncateKmDisplay } from '../../../utils/projectDistanceDisplay'
import { extractServerFieldErrors } from '../../../utils/serverValidation'
import { parseVietnamDateTime } from '../../../utils/surveyDateTimeValidation'
import { confirmedMissionVerificationTarget, missionIntervals, missionOfferLegs, missionPositions, missionStripLabels,
  operationalMissionLink, parseMissionVerificationSource, type MissionPosition, type MissionVerificationSource } from '../drone-review/missionOperations'

const RouteMap = lazy(() => import('../../../components/maps/TaskRouteMap').then(module => ({ default: module.RouteMap })))
const emptySegments: [] = []
const emptyMarkers: [] = []
const ignorePick = () => {}
const centerPosition: readonly MissionPosition[] = ['CENTER']
const fieldAliases = { dueAt: ['dueAt'], operatorId: ['operatorId'], legs: ['legs', 'legs.stripId', 'legs.fromM', 'legs.toM'] }

export function OperationalMissionOffer() {
  const user = useAuthStore(state => state.user)
  const epoch = useAuthStore(state => state.authEpoch)
  const [search, setSearch] = useSearchParams()
  const allowed = user?.role === RoleCode.PROJECT_MANAGER && !user.must_change_password
  const catalog = useQuery({ ...projectCatalogQuery(epoch, user?.id, user?.role), enabled: allowed, retry: false })
  const requested = search.get('projectId') ?? search.get('project') ?? ''
  const verification = parseMissionVerificationSource(search)
  const projects = catalog.isSuccess ? catalog.data : []
  const projectId = requested || (projects.length === 1 ? projects[0].id : '')
  const project = projects.find(row => row.id === projectId)
  useRecordProject(allowed ? project?.id : undefined)
  const listParams = new URLSearchParams({ flightSource: 'missions' })
  if (project) listParams.set('projectId', project.id)
  if (!allowed) return <EmptyState title="Tài khoản không có quyền giao chuyến" />
  return <div className="min-w-0 space-y-4 pb-8">
    <PageHeader title="Giao chuyến bay" actions={<Link className="rg-btn" to={'/pm/surveys?' + listParams}>Danh sách chuyến</Link>} />
    {catalog.isPending ? <SkeletonLayout variant="grid" />
      : catalog.isError ? <ErrorState message={aiApiErrorText(catalog.error)} onRetry={() => { void catalog.refetch() }} />
      : <>
        {projects.length ? <div className="max-w-xl"><RgSelect label="Dự án" required disabled={!!verification} value={project?.id ?? ''}
          options={projects.map(row => ({ value: row.id, label: row.name }))} onValueChange={value =>
            setSearch(new URLSearchParams({ flightSource: 'missions', projectId: value }), { replace: true })} /></div> : null}
        {verification === null || verification && !requested ? <p role="alert">Liên kết thiếu dự án, tuyến hoặc điểm xác minh.</p>
          : project ? verification ? <VerificationMissionOffer key={JSON.stringify([epoch, project.id, verification])}
            projectId={project.id} epoch={epoch} source={verification} />
            : <MissionRouteChooser key={JSON.stringify([epoch, project.id])} projectId={project.id} epoch={epoch} />
          : <EmptyState title={requested ? 'Dự án không có trong phạm vi được phép' : projects.length ? 'Chọn dự án để giao chuyến' : 'Chưa có dự án được phân quyền'} />}
      </>}
  </div>
}

function VerificationMissionOffer({ projectId, epoch, source }: { projectId: string; epoch: number; source: MissionVerificationSource }) {
  const { caseId, routeId, reportId, pointId } = source
  const verification = useQuery({
    queryKey: ['operational-case-detail', epoch, caseId, 'mission-verification', projectId],
    queryFn: ({ signal }) => readVerificationCase(caseId, projectId, signal), retry: false,
  })
  const inbox = useQuery({
    queryKey: ['operational-case-detail', epoch, caseId, 'mission-target', projectId, reportId, pointId],
    queryFn: async ({ signal }) => await findVerificationInboxPoint(projectId, caseId, reportId, pointId, signal) ?? null,
    enabled: verification.isSuccess && !verification.data.routeId, retry: false,
  })
  const target = verification.isSuccess ? confirmedMissionVerificationTarget(source, verification.data, inbox.isSuccess ? inbox.data ?? undefined : undefined) : undefined
  const route = useQuery({
    queryKey: ['mission-offer-route', epoch, projectId, routeId],
    queryFn: ({ signal }) => getOperationalRoute(projectId, routeId, signal), enabled: !!target, retry: false,
  })
  if (verification.isPending || verification.isSuccess && !verification.data.routeId && inbox.isPending) return <SkeletonLayout variant="grid" />
  if (verification.isError) return <ErrorState message={aiApiErrorText(verification.error)} onRetry={() => { void verification.refetch() }} />
  if (inbox.isError && !verification.data.routeId) return <ErrorState message={aiApiErrorText(inbox.error)} onRetry={() => { void inbox.refetch() }} />
  if (!target) return <EmptyState title="Chưa xác nhận được điểm phản ánh trên tuyến đã chọn" />
  if (!route.data) return route.isError
    ? <ErrorState message={aiApiErrorText(route.error)} onRetry={() => { void route.refetch() }} />
    : <SkeletonLayout variant="grid" />
  const reportCode = verification.data.reports.find(report => report.reportId === reportId)?.reportCode
  return <>
    <p className="text-sm">{reportCode ? `Xác minh điểm thuộc phản ánh ${reportCode}` : 'Đã xác nhận điểm phản ánh trên tuyến hiện hành'}</p>
    <MissionOfferForm route={route.data} projectId={projectId} epoch={epoch} verificationTarget={target}
      routeReady={route.isSuccess && !route.isFetching && !verification.isFetching && !inbox.isFetching}
      routeError={route.isError ? aiApiErrorText(route.error) : undefined} onRouteRefresh={route.refetch} />
  </>
}

function MissionRouteChooser({ projectId, epoch }: { projectId: string; epoch: number }) {
  const [routeId, setRouteId] = useState('')
  const routes = useInfiniteQuery({
    queryKey: ['mission-offer-route-list', epoch, projectId],
    queryFn: ({ signal, pageParam }) => listOperationalRoutes(projectId, { cursor: pageParam, limit: 25 }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor ?? undefined,
    retry: false,
  })
  const options = [...new Map(routes.data?.pages.flatMap(page => page.items).map(route => [route.routeId, route])).values()]
  const validRoute = options.some(route => route.routeId === routeId)
  const selected = useQuery({
    queryKey: ['mission-offer-route', epoch, projectId, routeId],
    queryFn: ({ signal }) => getOperationalRoute(projectId, routeId, signal),
    enabled: validRoute && (!routes.isError || routes.isFetchNextPageError), retry: false,
  })
  if (routes.isPending) return <SkeletonLayout variant="grid" />
  if (routes.isError && !routes.isFetchNextPageError) return <ErrorState message={aiApiErrorText(routes.error)} onRetry={() => { void routes.refetch() }} />
  if (!options.length) return <EmptyState title="Dự án chưa có tuyến công bố để giao bay" />
  return <>
    <div className="flex max-w-2xl flex-wrap items-end gap-2">
      <RgSelect className="min-w-0 flex-1" label="Tuyến đã công bố" required value={routeId} options={options.map(route => ({
        value: route.routeId,
        label: [...new Set(route.sections.map(section => section.code || section.name).filter(Boolean))].join(' · ') || `Tuyến ${route.routeId.slice(0, 8).toUpperCase()}`,
      }))} onValueChange={setRouteId} />
      {(routes.hasNextPage || routes.isFetchNextPageError) && <button type="button" className="rg-btn" disabled={routes.isFetching}
        onClick={() => { void routes.fetchNextPage() }}>{routes.isFetchingNextPage ? 'Đang tải…' : routes.isFetchNextPageError ? 'Thử lại' : 'Tải thêm tuyến'}</button>}
    </div>
    {routes.isFetchNextPageError && <p role="alert">{aiApiErrorText(routes.error)}</p>}
    {validRoute && (selected.isError && !selected.data ? <ErrorState message={aiApiErrorText(selected.error)} onRetry={() => { void selected.refetch() }} />
      : selected.data ? <MissionOfferForm key={routeId} route={selected.data} projectId={projectId} epoch={epoch}
        routeReady={selected.isSuccess && !selected.isFetching} routeError={selected.isError ? aiApiErrorText(selected.error) : undefined}
        onRouteRefresh={selected.refetch} /> : <SkeletonLayout variant="grid" />)}
  </>
}

function MissionOfferForm({ route, projectId, epoch, routeReady, routeError, onRouteRefresh, verificationTarget }: {
  route: OperationalRoute & { sourceCurrent?: boolean }; projectId: string; epoch: number; routeReady: boolean;
  routeError?: string; onRouteRefresh: () => Promise<unknown>; verificationTarget?: MissionOffer['verificationTargets'][number]
}) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [operatorId, setOperatorId] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [positions, setPositions] = useState<Record<string, readonly MissionPosition[]>>({})
  const [checkedVersion, setCheckedVersion] = useState(route.geometryVersion)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<ReturnType<typeof extractServerFieldErrors<keyof typeof fieldAliases>>>({})
  const [busy, setBusy] = useState(false)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const inFlight = useRef(false)
  const intents = useRef(new Map<string, { key: string; body: MissionOffer }>())
  const operators = useInfiniteQuery({
    queryKey: ['mission-offer-operators', epoch, projectId, route.routeId],
    queryFn: ({ signal, pageParam }) => personnelService.fetchOperationalAssignees(projectId,
      { routeId: route.routeId, role: 'OPERATOR', sort: 'name', limit: 50, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor ?? undefined,
    retry: false,
  })
  const operatorRows = [...new Map(operators.data?.pages.flatMap(page => page.items).map(operator => [operator.userId, operator])).values()]
  const intervals = missionIntervals(route.sections)
  const selections = intervals.map(interval => positions[`${interval.fromM}:${interval.toM}`] ?? centerPosition)
  const stale = route.sourceCurrent === false || checkedVersion !== route.geometryVersion
  const videoCount = selections.reduce((sum, row) => sum + row.length, 0)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!routeReady || stale || inFlight.current || useAuthStore.getState().authEpoch !== epoch) return
    setError('')
    setFieldErrors({})
    const due = parseVietnamDateTime(dueAt)
    if (!due.ok) { setFieldErrors({ dueAt: due.error }); return }
    if ((!operators.isSuccess && !operators.isFetchNextPageError) || !operatorRows.some(operator => operator.userId === operatorId)) {
      setFieldErrors({ operatorId: 'Chọn Operator được phép nhận chuyến trên tuyến này.' }); return
    }
    const signature = JSON.stringify([route.routeId, route.geometryVersion, operatorId, due.isoUtc, intervals, selections.map(row => [...row].sort()), verificationTarget])
    let intent = intents.current.get(signature)
    if (!intent) {
      if (due.instantMs <= Date.now()) { setFieldErrors({ dueAt: 'Hạn nộp phải sau thời điểm hiện tại.' }); return }
      let legs: MissionOffer['legs']
      try { legs = missionOfferLegs(intervals, selections) }
      catch { setFieldErrors({ legs: 'Chọn ít nhất một vị trí quay cho từng chặng.' }); return }
      const body: MissionOffer = { routeId: route.routeId, geometryVersion: route.geometryVersion, operatorId,
        dueAt: due.isoUtc, planMode: 'MISSION_POSITIONS', legs, verificationTargets: verificationTarget ? [verificationTarget] : [] }
      intent = { key: crypto.randomUUID(), body }
      intents.current.set(signature, intent)
    }
    inFlight.current = true
    setBusy(true)
    const current = () => active.current && useAuthStore.getState().authEpoch === epoch
    try {
      const result = await droneMissionService.offer(projectId, intent.body, intent.key)
      if (!current()) return
      void client.invalidateQueries({ queryKey: ['operational-drone-missions', epoch] })
      if (verificationTarget) {
        void client.invalidateQueries({ queryKey: ['operational-case-inbox', epoch] })
        void client.invalidateQueries({ queryKey: ['operational-case-detail', epoch, verificationTarget.caseId] })
      }
      navigate(operationalMissionLink(projectId, result.missionId), { replace: true })
    } catch (failure) {
      if (!current()) return
      const response = (failure as { response?: { status?: number; data?: { code?: string } } })?.response
      const code = response?.data?.code
      setFieldErrors({ ...extractServerFieldErrors(failure, fieldAliases), ...(code === 'invalid_due_at' ? { dueAt: 'Hạn nộp không hợp lệ.' } : {}) })
      if (response?.status === 409 && code === 'geometry_changed') {
        setCheckedVersion('')
        setError('Tuyến đã thay đổi. Kiểm tra lại chặng và vị trí quay trước khi giao.')
        void onRouteRefresh()
      } else setError(code === 'route_projection_unavailable' ? 'Tuyến chưa có dữ liệu quy chiếu cần thiết để giao bay.' : aiApiErrorText(failure))
    } finally {
      inFlight.current = false
      if (current()) setBusy(false)
    }
  }

  return <form noValidate onSubmit={submit} className="min-w-0 space-y-4">
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <section aria-label="Tuyến hiện hành" className="rg-holo-card min-w-0 rounded-xl p-4">
        <h2 className="mb-3 font-semibold">Tuyến hiện hành</h2>
        <Suspense fallback={<p role="status">Đang mở bản đồ…</p>}>
          <RouteMap singlePoint={false} coords={route.centerline} segments={emptySegments} markers={emptyMarkers}
            sourcesReady reference={null} start={null} end={null} onPick={ignorePick} readOnly />
        </Suspense>
      </section>
      <section aria-label="Chặng và vị trí quay" className="rg-holo-card min-w-0 space-y-3 rounded-xl p-4">
        <h2 className="font-semibold">Chặng và vị trí quay</h2>
        {intervals.length ? <p className="text-sm">{intervals.length} chặng · {videoCount} video yêu cầu</p> : <p>Không có lý trình liên tục để lập chặng.</p>}
        {intervals.map(({ fromM, toM }, index) => {
          const key = `${fromM}:${toM}`
          return <fieldset key={key} disabled={busy} className="rounded-lg border border-[var(--border)] p-2">
            <legend className="px-1 font-medium">Km {truncateKmDisplay(fromM / 1000)} – {truncateKmDisplay(toM / 1000)}</legend>
            <div className="flex flex-wrap gap-2">
              {missionPositions.map(position => <label key={position} className="flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm">
                <input type="checkbox" checked={selections[index].includes(position)} className="accent-[var(--accent)]"
                  onChange={event => {
                    const enabled = event.target.checked
                    const values = selections[index]
                    setPositions(previous => ({ ...previous, [key]: enabled ? [...values, position] : values.filter(code => code !== position) }))
                    setFieldErrors(previous => ({ ...previous, legs: undefined }))
                  }} />
                {missionStripLabels[position]}
              </label>)}
            </div>
          </fieldset>
        })}
        {fieldErrors.legs && <p role="alert" className="text-[var(--danger)]">{fieldErrors.legs}</p>}
      </section>
    </div>
    <div className="grid max-w-4xl items-start gap-3 md:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <RgSelect label="Operator" required disabled={busy || (!operators.isSuccess && !operators.isFetchNextPageError)}
          value={operatorId} error={fieldErrors.operatorId} options={operatorRows.map(operator => ({ value: operator.userId, label: operator.displayName }))}
          onValueChange={value => { setOperatorId(value); setFieldErrors(previous => ({ ...previous, operatorId: undefined })) }} />
        {operators.isPending && <p role="status">Đang đọc Operator…</p>}
        {operators.isSuccess && !operatorRows.length && <p>Chưa có Operator đủ điều kiện trên tuyến.</p>}
        {operators.isError && <p role="alert">{aiApiErrorText(operators.error)}</p>}
        {(operators.hasNextPage || operators.isError) && <button type="button" className="rg-btn" disabled={operators.isFetching || busy}
          onClick={() => { void (operators.isError && !operators.isFetchNextPageError ? operators.refetch() : operators.fetchNextPage()) }}>
          {operators.isError ? 'Thử lại' : 'Tải thêm Operator'}</button>}
      </div>
      <label className="grid min-w-0 gap-1 text-sm">Hạn nộp (UTC+07:00)
        <input type="datetime-local" required disabled={busy} aria-invalid={!!fieldErrors.dueAt}
          aria-describedby={fieldErrors.dueAt ? 'mission-due-error' : undefined}
          className="min-h-10 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-[var(--foreground)]"
          value={dueAt} onChange={event => { setDueAt(event.target.value); setFieldErrors(previous => ({ ...previous, dueAt: undefined })) }} />
        {fieldErrors.dueAt && <span id="mission-due-error" role="alert" className="text-[var(--danger)]">{fieldErrors.dueAt}</span>}
      </label>
    </div>
    {routeError && <ErrorState message={routeError} onRetry={() => { void onRouteRefresh() }} />}
    {route.sourceCurrent === false && <p role="alert">Nguồn tuyến đã thay đổi. Cập nhật tuyến công bố trước khi giao.</p>}
    {routeReady && route.sourceCurrent !== false && stale && <button type="button" className="rg-btn" onClick={() => {
      setCheckedVersion(route.geometryVersion); setError('')
    }}>Xác nhận đã kiểm tra tuyến mới</button>}
    {error && <p role="alert" className="text-[var(--danger)]">{error}</p>}
    <button type="submit" disabled={busy || stale || !routeReady || !intervals.length}
      className="rg-btn [background:var(--cta-bg)] text-[var(--cta-fg)] hover:[background:var(--cta-hover-bg)]">
      {busy ? 'Đang giao chuyến…' : 'Giao chuyến bay'}
    </button>
  </form>
}
