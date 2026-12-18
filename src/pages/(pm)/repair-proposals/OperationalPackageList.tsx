import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../../../components/arc/button/button'
import { PageHeader } from '../../../components/ui/PageHeader'
import { RoleCode } from '../../../types/enums'
import { listOperationalRoutes } from '../../../api/services/operationalRouteService'
import { isOperationalId, sameId } from '../../../api/services/pm13FieldDomain'
import { pm13Field, type Versioned } from '../../../api/services/pm13FieldService'
import { pm13Operations, type OperationsPackageQueue } from '../../../api/services/pm13OperationsService'
import { pm13Packages, type PackagePlan, type PlanLine } from '../../../api/services/pm13PackageService'
import { OperationalError, OperationalPaging, OperationalProject, operationalKind, operationalState, operationalTime, useOperationalCommand, useOperationalPages, useOperationalScope } from '../field-tasks/OperationalControls'

export type PackageScope = ReturnType<typeof useOperationalScope>
export const packageCard = 'space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4'
export const packageErrors = { 'Phương án': ['items', 'planRevisionId', 'previousRevisionId'], 'Đội': ['crewId'],
  'Hạn': ['endsAt', 'nextEndsAt'], 'Tuyến': ['routeId', 'roadSectionId'], 'Kết quả sửa nhanh': ['fastTrackResultIds'], 'Kết luận': ['decision', 'reason'] }
const states = ['SUBMITTED', 'RETURNED', 'APPROVED', 'DISPATCHED', 'CLOSED', 'WITHDRAWN']
export function packageUrl(base: string, view: 'proposals' | 'acceptance', projectId: string, id: string) {
  return base + '/' + view + '/' + id + '?' + new URLSearchParams({ projectId, source: 'operations' })
}

export function OperationalPackageList({ view }: { view: 'proposals' | 'acceptance' }) {
  const value = useOperationalScope()
  const { projectId, params, setParams, actor, scope } = value
  const base = actor?.role === RoleCode.SUPERVISOR ? '/sup' : '/pm'
  const state = params.get('state') ?? '', waiting = params.get('waitingFor'), submission = params.get('submission')
  const isSup = actor?.role === RoleCode.SUPERVISOR
  const queueParam: OperationsPackageQueue | undefined = isSup
    ? view === 'acceptance'
      ? 'pendingAcceptance'
      : submission === 'FIRST'
        ? 'newPlans'
        : submission === 'RESUBMITTED'
          ? 'resubmittedPlans'
          : waiting === 'SUPERVISOR'
            ? 'pendingApproval'
            : undefined
    : undefined
  const creating = view === 'proposals' && actor?.role === RoleCode.PROJECT_MANAGER && params.get('create') === 'true'
  const [typed, setTyped] = useState(''), [search, setSearch] = useState('')
  const query = useOperationalPages(['pm13-packages', ...scope, projectId, state, queueParam ?? '', search], !!projectId && !creating,
    (cursor, signal) => pm13Operations.packages(projectId, { cursor, state: states.includes(state) ? state : undefined, queue: queueParam, search }, signal), row => row.packageId)
  const rows = query.isError ? [] : query.rows
  function patch(change: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    next.set('source', 'operations')
    for (const [key, item] of Object.entries(change)) item === null ? next.delete(key) : next.set(key, item)
    setParams(next)
  }
  return <div className="space-y-4">
    <PageHeader title={view === 'acceptance' ? 'Nghiệm thu đợt sửa chữa' : 'Phương án theo đợt sửa chữa'} />
    <OperationalProject value={value} />
    <nav className="flex flex-wrap gap-2" aria-label="Hồ sơ sửa chữa">
      <Link className="rg-btn" to={base + '/' + view + (projectId ? '?' + new URLSearchParams({ projectId }) : '')}>Hồ sơ trước đây</Link>
      {view === 'proposals' && actor?.role === RoleCode.PROJECT_MANAGER && projectId &&
        <Button onClick={() => patch({ create: creating ? null : 'true' })}>{creating ? 'Về danh sách đợt' : 'Trình đợt sửa chữa'}</Button>}
    </nav>
    {projectId && (creating ? <PlanForm key={JSON.stringify([...scope, projectId])} value={value} /> : <section className="space-y-4">
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); setSearch(typed.trim()) }}>
        <label className="grid gap-1">Tìm theo mã đợt <input className="rg-input" value={typed} maxLength={255} onChange={event => setTyped(event.target.value)} /></label>
        <Button type="submit" variant="secondary">Tìm</Button>
        <label className="grid gap-1">Trạng thái <select className="rg-input" value={state} onChange={event =>
          patch({ state: event.target.value || null, waitingFor: null, submission: null })}>
          <option value="">Tất cả</option>{states.map(item => <option key={item} value={item}>{operationalState(item, 'proposal')}</option>)}
        </select></label>
        {waiting && <Button type="button" variant="secondary" onClick={() => patch({ waitingFor: null, submission: null })}>Bỏ lọc chờ Giám sát</Button>}
      </form>
      {waiting === 'SUPERVISOR' && <p className="text-sm">Chờ Giám sát{submission === 'FIRST' ? ' · Lần đầu' : submission === 'RESUBMITTED' ? ' · Trình lại' : ''}</p>}
      {query.isPending && <p role="status">Đang tải các đợt…</p>}
      <OperationalError error={query.error} retry={() => void query.refetch()} />
      {query.isSuccess && !rows.length && <p role="status">{query.hasNextPage ? 'Các trang đã tải chưa có đợt phù hợp.' : 'Không có đợt phù hợp.'}</p>}
      <div className="grid gap-3 md:grid-cols-2">{rows.map(row => <article key={row.packageId} className={packageCard}>
        <h3 className="font-semibold">{row.packageCode || 'Đợt sửa chữa'}</h3>
        <p className="text-sm">{operationalKind(row.kind)} · {operationalState(row.state, 'proposal')}</p>
        <p className="text-sm">{row.revision != null ? 'Bản ' + row.revision + ' · ' : ''}Trình lúc {operationalTime(row.submittedAt)}</p>
        <Link className="rg-btn" to={packageUrl(base, view, projectId, row.packageId)}
          state={{ operationalPackageId: row.packageId, caseIds: row.caseIds }}>Mở đợt</Link>
      </article>)}</div>
      <OperationalPaging loading={query.isFetchingNextPage} next={query.hasNextPage} more={() => void query.fetchNextPage()} />
    </section>)}
  </div>
}

export function PlanForm({ value, prior, read }: { value: PackageScope; prior?: Versioned<PackagePlan>; read?: () => Promise<unknown> }) {
  const { projectId, scope } = value
  const navigate = useNavigate(), client = useQueryClient()
  const [routeId, setRouteId] = useState(prior?.data.routeId ?? '')
  const [selected, setSelected] = useState<PlanLine[]>(prior?.data.items ?? [])
  const [fastIds, setFastIds] = useState<string[]>(prior?.data.fastTrackResultIds ?? [])
  const [receiptId, setReceiptId] = useState('')
  const command = useOperationalCommand(scope)
  const routes = useOperationalPages(['pm13-plan-routes', ...scope, projectId], !prior,
    (cursor, signal) => listOperationalRoutes(projectId, { cursor, limit: 20 }, signal), row => row.routeId)
  const worklist = useOperationalPages(['pm13-plan-defects', ...scope, projectId, routeId], isOperationalId(routeId) && !prior,
    (cursor, signal) => pm13Field.worklist(projectId, routeId, cursor, signal), row => row.defectId)
  const results = useOperationalPages(['pm13-plan-fast-results', ...scope, projectId, routeId], isOperationalId(routeId) && !prior,
    (cursor, signal) => pm13Operations.results(projectId, { routeId, cursor, kind: 'FAST_TRACK', canReview: false }, signal), row => row.resultId)
  const fast = results.rows.filter(row => sameId(row.routeId, routeId) && row.kind === 'FAST_TRACK' && row.state === 'ACCEPTED' && row.canReview === false)
  const canSubmit = isOperationalId(routeId) && (selected.length > 0 || fastIds.length > 0) && !command.pending && !receiptId &&
    (prior || !worklist.isError && !results.isError) && selected.every(row => row.method.trim())
  function submit() {
    if (!canSubmit) return
    const input = { routeId, items: selected.map(row => ({ ...row, method: row.method.trim(), checkIds: row.checkIds.map(check => check.trim()).filter(Boolean) })),
      fastTrackResultIds: fastIds, ...(prior ? { previousRevisionId: prior.data.planRevisionId } : {}) }
    let packageId = ''
    void command.run(JSON.stringify(input), async key => {
      const receipt = await pm13Packages.submit(projectId, input, key, prior)
      packageId = receipt.packageId
      setReceiptId(packageId)
    }, async () => {
      await client.invalidateQueries({ queryKey: ['pm13-packages', ...scope, projectId] })
      if (read) await read()
      if (packageId && !prior) navigate(packageUrl('/pm', 'proposals', projectId, packageId))
    }, 'Đã trình toàn bộ phương án.')
  }
  return <form className={packageCard} onSubmit={event => { event.preventDefault(); submit() }}>
    <h2 className="font-semibold">{prior ? 'Trình lại toàn bộ phương án' : 'Trình phương án theo tuyến'}</h2>
    {!prior && <>
      <label>Tuyến <select className="rg-input max-w-full" required value={routeId} onChange={event => {
        setRouteId(event.target.value); setSelected([]); setFastIds([])
      }}><option value="">Chọn tuyến</option>{routes.rows.map((row, index) => <option key={row.routeId} value={row.routeId}>
        {row.sections.map(section => section.name ?? section.code).filter(Boolean).join(' · ') || 'Tuyến ' + (index + 1)}
      </option>)}</select></label>
      <OperationalError error={routes.error} retry={() => void routes.refetch()} />
      <OperationalPaging loading={routes.isFetchingNextPage} next={routes.hasNextPage} more={() => void routes.fetchNextPage()} />
    </>}
    {!prior && isOperationalId(routeId) && <div className="grid gap-3 md:grid-cols-2">
      <fieldset className="space-y-2"><legend className="font-medium">Lỗi sửa thông thường</legend>
        {worklist.rows.filter(row => row.state === 'VERIFIED').map((row, index) => <label className="flex gap-2" key={row.defectId}>
          <input type="checkbox" checked={selected.some(item => sameId(item.defectId, row.defectId))} onChange={event => {
            const checked = event.target.checked
            setSelected(previous => checked ? [...previous, { defectId: row.defectId, method: '', feasible: false, checkIds: [] }]
              : previous.filter(item => !sameId(item.defectId, row.defectId)))
          }} />{row.defectCode || 'Lỗi ' + (index + 1)}{row.code ? ' · ' + row.code : ''}
        </label>)}
        <OperationalError error={worklist.error} retry={() => void worklist.refetch()} />
        <OperationalPaging loading={worklist.isFetchingNextPage} next={worklist.hasNextPage} more={() => void worklist.fetchNextPage()} />
      </fieldset>
      <fieldset className="space-y-2"><legend className="font-medium">Kết quả sửa nhanh đã chấp nhận</legend>
        {results.isSuccess && !fast.length && <p role="status">Trang này chưa có kết quả sửa nhanh đủ điều kiện.</p>}
        {fast.map((row, index) => <label className="flex gap-2" key={row.resultId}>
          <input type="checkbox" checked={fastIds.includes(row.resultId)} onChange={event => {
            const checked = event.target.checked
            setFastIds(previous => checked ? [...previous, row.resultId] : previous.filter(id => id !== row.resultId))
          }} />{row.resultCode || 'Kết quả ' + (index + 1)}
        </label>)}
        <OperationalError error={results.error} retry={() => void results.refetch()} />
        <OperationalPaging loading={results.isFetchingNextPage} next={results.hasNextPage} more={() => void results.fetchNextPage()} />
      </fieldset>
    </div>}
    {selected.map((row, index) => {
      const name = prior?.data.defects?.find(item => sameId(item.defectId, row.defectId))?.defectCode ??
        worklist.rows.find(item => sameId(item.defectId, row.defectId))?.defectCode ?? 'Lỗi ' + (index + 1)
      const edit = (fields: Partial<PlanLine>) => setSelected(previous => previous.map(item => sameId(item.defectId, row.defectId) ? { ...item, ...fields } : item))
      return <fieldset key={row.defectId} className="grid gap-2"><legend className="font-medium">{name}</legend>
        <label className="grid gap-1">Phương pháp <input required className="rg-input" value={row.method} onChange={event => edit({ method: event.target.value })} /></label>
        <label className="grid gap-1">Mã tiêu chí kiểm tra, cách nhau bằng dấu phẩy
          <input className="rg-input" value={row.checkIds.join(',')} onChange={event => edit({ checkIds: event.target.value.split(',') })} />
        </label>
        <label className="flex gap-2"><input type="checkbox" checked={row.feasible} onChange={event => edit({ feasible: event.target.checked })} /> Phương án khả thi</label>
      </fieldset>
    })}
    <OperationalError error={command.error} fieldAliases={packageErrors} />
    {command.message && <p role="status">{command.message}</p>}
    <Button type="submit" disabled={!canSubmit}>{prior ? 'Trình lại đợt' : 'Trình toàn bộ đợt'}</Button>
  </form>
}
