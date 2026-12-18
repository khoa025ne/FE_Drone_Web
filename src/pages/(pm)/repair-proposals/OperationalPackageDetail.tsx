import React, { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../../../components/arc/button/button'
import { PageHeader } from '../../../components/ui/PageHeader'
import { RoleCode } from '../../../types/enums'
import { useAuthStore } from '../../../store/authStore'
import { resetCaseReportMembership } from '../../../api/services/caseReportQueries'
import { isOperationalId, sameId } from '../../../api/services/pm13FieldDomain'
import type { CrewTaskDetail } from '../../../api/services/pm13FieldService'
import { pm13Operations, type OperationsPage, type OperationsPackage } from '../../../api/services/pm13OperationsService'
import { finalConfirmation, pm13Packages } from '../../../api/services/pm13PackageService'
import { OperationalEvidence } from '../field-tasks/OperationalEvidence'
import { OperationalError, operationalKind, operationalState, operationalTime, useOperationalCommand, useOperationalScope } from '../field-tasks/OperationalControls'
import { packageCard, packageErrors, packageUrl, PlanForm, type PackageScope } from './OperationalPackageList'
import { PackageAttempt, PackageDispatch, PlanApproval } from './OperationalPackageActions'

type View = 'proposal' | 'dispatch' | 'acceptance'

export async function refreshPackageReadback(actions: {
  isCurrent: () => boolean
  refreshCases: () => Promise<unknown>
  refreshRoute: () => Promise<unknown>
  lookupCases: () => Promise<boolean>
}) {
  if (!actions.isCurrent()) return
  const membership = async () => {
    await actions.refreshCases()
    if (actions.isCurrent() && await actions.lookupCases() && actions.isCurrent()) await actions.refreshCases()
  }
  const results = await Promise.allSettled([membership(), actions.refreshRoute()])
  const error = results.find(result => result.status === 'rejected')
  if (error?.status === 'rejected') throw error.reason
}

function PackageDetails({ value, packageId, view }: { value: PackageScope; packageId: string; view: View }) {
  const location = useLocation(), client = useQueryClient()
  const { projectId, scope, actor, epoch } = value
  const [confirmed, setConfirmed] = useState(false)
  const [released, setReleased] = useState<boolean>()
  const [dispatchedTask, setDispatchedTask] = useState<CrewTaskDetail>()
  const supervisor = actor?.role === RoleCode.SUPERVISOR
  const base = supervisor ? '/sup' : '/pm'
  const plan = useQuery({ queryKey: ['pm13-package-plan', ...scope, projectId, packageId],
    queryFn: ({ signal }) => pm13Packages.plan(projectId, packageId, signal), retry: false })
  const data = plan.isError ? undefined : plan.data?.data
  const execution = useQuery({ queryKey: ['pm13-package-execution', ...scope, projectId, packageId, data?.planRevisionId],
    queryFn: ({ signal }) => pm13Packages.execution(projectId, data!, signal), enabled: view === 'acceptance' && data?.kind === 'NORMAL' &&
      ['DISPATCHED', 'CLOSED'].includes(data.state), retry: false })
  const work = execution.isError ? undefined : execution.data?.data
  const canConfirm = supervisor && data && plan.data && !!finalConfirmation(plan.data, work ? execution.data : undefined)
  const command = useOperationalCommand(scope)
  const readPlan = () => Promise.all([plan.refetch({ throwOnError: true }), client.invalidateQueries({ queryKey: ['pm13-packages', ...scope, projectId] })])
  function confirmPackage() {
    if (!plan.data || !canConfirm || !confirmed) return
    const packagePlan = plan.data
    const binding = location.state as { operationalPackageId?: string; caseIds?: unknown } | null
    const navigation = sameId(binding?.operationalPackageId, packageId) && Array.isArray(binding?.caseIds) ? binding.caseIds : []
    const cached = client.getQueriesData<{ pages: OperationsPage<OperationsPackage>[] }>({ queryKey: ['pm13-packages', ...scope, projectId] })
    const list = cached.flatMap(([, data]) => data?.pages?.flatMap(page => page.items) ?? [])
      .filter(row => sameId(row.packageId, packageId)).flatMap(row => row.caseIds ?? [])
    const cases = new Set([...(packagePlan.data.caseIds ?? []), ...navigation, ...list].filter(isOperationalId))
    const isCurrent = () => {
      const session = useAuthStore.getState()
      return session.authEpoch === epoch && session.user?.id === actor?.id && session.user?.role === actor?.role
    }
    let confirmedReadback: Promise<PromiseSettledResult<void>[]> | undefined
    void command.run(JSON.stringify([packagePlan.data.planRevisionId, work?.round, work ? execution.data?.etag : packagePlan.etag]), async key => {
      const receipt = await pm13Packages.confirm(projectId, packagePlan, work ? execution.data : undefined, key)
      if (isCurrent()) {
        setReleased(receipt.routeReleased)
        setConfirmed(false)
      }
      confirmedReadback = Promise.allSettled([refreshPackageReadback({
        isCurrent,
        refreshCases: () => Promise.all([resetCaseReportMembership(client, epoch, [...cases]),
          client.invalidateQueries({ queryKey: ['operational-case-inbox', epoch] }),
          ...[...cases].map(caseId => client.invalidateQueries({ queryKey: ['operational-case-detail', epoch, caseId] })),
        ]),
        refreshRoute: () => Promise.all([
          client.invalidateQueries({ queryKey: ['pm13-route-task-lock', ...scope, projectId, packagePlan.data.routeId] }),
          client.invalidateQueries({ queryKey: ['pm13-field-routes', ...scope, projectId] }),
          client.invalidateQueries({ queryKey: ['pm13-plan-routes', ...scope, projectId] }),
          client.invalidateQueries({ queryKey: ['operational-routes', epoch, actor?.id, projectId] }),
          client.invalidateQueries({ queryKey: ['operational-route', epoch, actor?.id, projectId] }),
        ]),
        lookupCases: async () => {
          if (cases.size) return false
          const page = await pm13Operations.packages(projectId, { search: packagePlan.data.packageCode || packageId, limit: 10 })
          page.items.filter(row => sameId(row.packageId, packageId)).flatMap(row => row.caseIds ?? []).filter(isOperationalId).forEach(id => cases.add(id))
          return cases.size > 0
        },
      })])
    }, async () => {
      if (!isCurrent()) return
      const [, , readback] = await Promise.all([readPlan(),
        work ? execution.refetch({ throwOnError: true }) : undefined, confirmedReadback])
      const failure = readback?.find(result => result.status === 'rejected')
      if (failure?.status === 'rejected') throw failure.reason
    }, 'Đã công bố nghiệm thu đợt sửa chữa.')
  }
  const defectName = (defectId: string, index: number) => data?.defects?.find(defect => sameId(defect.defectId, defectId))?.defectCode || 'Lỗi ' + (index + 1)
  return <div className="space-y-4">
    <PageHeader title={data?.packageCode || 'Đợt sửa chữa'} />
    <Link className="rg-btn" to={base + (view === 'acceptance' ? '/acceptance?' : '/proposals?') + new URLSearchParams({ projectId, source: 'operations' })}>Về danh sách đợt</Link>
    {plan.isPending && <p role="status">Đang tải phương án…</p>}
    <OperationalError error={plan.error} retry={() => void plan.refetch()} />
    {data && plan.data && <>
      <section className={packageCard}>
        <h2 className="font-semibold">{operationalKind(data.kind)} · {operationalState(data.state, 'proposal')}</h2>
        {data.closedAt && <p>Đã công bố lúc {operationalTime(data.closedAt)}</p>}
        {data.items.map((line, index) => <div key={line.defectId} className="space-y-1 text-sm">
          <p className="font-medium">{defectName(line.defectId, index)} · {line.method}</p>
          <p>{line.feasible ? 'Khả thi' : 'Chưa xác nhận khả thi'} · {line.checkIds.join(', ')}</p>
          {data.comments?.filter(comment => sameId(comment.defectId, line.defectId)).map((comment, index) => <p key={index}>Lý do trả · {comment.reason}</p>)}
        </div>)}
        {data.fastTrackResultIds.length > 0 && <div className="space-y-2">
          <h3>{data.fastTrackResultIds.length} kết quả sửa nhanh</h3>
          {data.fastTrackSummary?.filter(item => data.fastTrackResultIds.some(id => sameId(id, item.resultId)) && item.state === 'ACCEPTED').map(item =>
            <details key={item.resultId}><summary>{item.resultCode || 'Kết quả đã chấp nhận'}</summary>
              <div className="flex flex-wrap gap-2">{item.evidenceRefs?.filter(ref => isOperationalId(ref.fileId) && isOperationalId(ref.sourceId)).map((ref, index) =>
                <OperationalEvidence key={ref.fileId + ':' + ref.sourceId} refValue={ref} projectId={projectId} label={'Ảnh kết quả ' + (index + 1)} preview={false} />)}</div>
            </details>)}
        </div>}
      </section>
      {view === 'proposal' && !supervisor && data.state === 'RETURNED' && <PlanForm key={data.planRevisionId} value={value} prior={plan.data} read={readPlan} />}
      {view === 'proposal' && supervisor && data.kind === 'NORMAL' && data.state === 'SUBMITTED' &&
        <PlanApproval key={data.planRevisionId} plan={plan.data} value={value} read={readPlan} />}
      {view === 'proposal' && !supervisor && data.kind === 'NORMAL' && data.state === 'APPROVED' &&
        <Link className="rg-btn" to={'/pm/repair-batches/assign?' + new URLSearchParams({ projectId, packageId, source: 'operations' })}>Giao cả đợt</Link>}
      {view === 'dispatch' && !supervisor && data.kind === 'NORMAL' && data.state === 'APPROVED' &&
        <PackageDispatch key={data.planRevisionId} plan={plan.data} value={value} read={readPlan} onTask={setDispatchedTask} />}
      {dispatchedTask && <Link className="rg-btn" to={'/pm/field-tasks?' + new URLSearchParams({ projectId, tab: 'tasks', taskId: dispatchedTask.taskId })}>
        {dispatchedTask.taskCode || 'Mở nhiệm vụ đã giao'}
      </Link>}
      {view !== 'acceptance' && (data.kind === 'FAST_TRACK_ONLY' || ['DISPATCHED', 'CLOSED'].includes(data.state)) &&
        <Link className="rg-btn" to={packageUrl(base, 'acceptance', projectId, packageId)} state={location.state}>Mở hồ sơ nghiệm thu</Link>}
      <OperationalError error={execution.error} retry={() => void execution.refetch()} />
      {execution.isLoading && <p role="status">Đang tải vòng thi công…</p>}
      {work && <section className="space-y-3">
        <h2 className="font-semibold">Vòng {work.round} · {work.currentRoundReceivedCount}/{work.currentRoundRequiredCount} mục đã nộp · {work.acceptedCount} đã đạt</h2>
        <p>Hạn {operationalTime(work.timing?.dueAt)}{work.nextEndsAt ? ' · Hạn vòng tiếp theo ' + operationalTime(work.nextEndsAt) : ''}</p>
        {work.rows.map((row, index) => <PackageAttempt key={row.attemptId ?? row.defectId + ':' + row.round}
          row={row} name={defectName(row.defectId, index)} value={value} execution={work} review={actor?.role === RoleCode.PROJECT_MANAGER}
          read={() => execution.refetch({ throwOnError: true })} />)}
        {!!work.history?.length && <details className={packageCard}><summary>Lịch sử các lượt nộp</summary>
          {work.history.map((row, index) => <PackageAttempt key={row.attemptId ?? index} row={row} name={defectName(row.defectId, index)}
            value={value} execution={work} read={() => execution.refetch({ throwOnError: true })} />)}
        </details>}
      </section>}
      {view === 'acceptance' && canConfirm && <form className={packageCard} onSubmit={event => { event.preventDefault(); confirmPackage() }}>
        <h2 className="font-semibold">Xác nhận và công bố nghiệm thu</h2>
        <label className="flex gap-2"><input type="checkbox" checked={confirmed} disabled={command.pending} onChange={event => setConfirmed(event.target.checked)} /> Đã đối chiếu hồ sơ đợt</label>
        <Button type="submit" disabled={!confirmed || command.pending}>Xác nhận nghiệm thu</Button>
      </form>}
      <OperationalError error={command.error} fieldAliases={packageErrors} />
      {command.message && <p role="status">{command.message}{released === true ? ' Tuyến đã được giải phóng.' : ''}</p>}
    </>}
  </div>
}

export function OperationalPackageDetail({ packageId, view }: { packageId?: string; view: View }) {
  const value = useOperationalScope()
  return <div className="space-y-4">
    {value.catalog.isPending && <p role="status">Đang xác minh quyền dự án…</p>}
    {value.missingProject && <p role="alert">Dự án trong liên kết không thuộc phạm vi được phép.</p>}
    <OperationalError error={value.catalog.error} retry={() => void value.catalog.refetch()} />
    {!isOperationalId(packageId) && <p role="alert">Liên kết chưa xác định đợt sửa chữa hợp lệ.</p>}
    {isOperationalId(packageId) && value.projectId && <PackageDetails key={JSON.stringify([...value.scope, value.projectId, packageId, view])}
      value={value} packageId={packageId} view={view} />}
  </div>
}
