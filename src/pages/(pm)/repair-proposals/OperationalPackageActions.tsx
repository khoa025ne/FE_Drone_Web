import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '../../../components/arc/button/button'
import { personnelService } from '../../../api/services/personnelService'
import { isOperationalId, sameId, scopedEvidence } from '../../../api/services/pm13FieldDomain'
import { pm13Field, type CrewTaskDetail, type Versioned } from '../../../api/services/pm13FieldService'
import { pm13Packages, type AttemptDecision, type AttemptRow, type PackageExecution, type PackagePlan, type PlanDecision } from '../../../api/services/pm13PackageService'
import { OperationalEvidence } from '../field-tasks/OperationalEvidence'
import { OperationalError, OperationalPaging, operationalDeadline, operationalState, operationalTime, useOperationalCommand, useOperationalPages } from '../field-tasks/OperationalControls'
import { packageCard, packageErrors, type PackageScope } from './OperationalPackageList'

export function PlanApproval({ plan, value, read }: { plan: Versioned<PackagePlan>; value: PackageScope; read: () => Promise<unknown> }) {
  const [items, setItems] = useState<Record<string, PlanDecision>>({})
  const command = useOperationalCommand(value.scope)
  const decisions = plan.data.items.flatMap(row => items[row.defectId] ? [items[row.defectId]] : [])
  const eligible = plan.etag && decisions.length === plan.data.items.length && decisions.every(row => row.decision === 'PASS' || row.reason?.trim())
  return <form className={packageCard} onSubmit={event => {
    event.preventDefault()
    if (!eligible) return
    const normalized = decisions.map(row => ({ ...row, reason: row.reason?.trim() || null }))
    void command.run(JSON.stringify([plan.data.planRevisionId, normalized]),
      key => pm13Packages.decide(value.projectId, plan, normalized, key), read, 'Đã gửi quyết định toàn đợt.')
  }}>
    <h2 className="font-semibold">Quyết định phương án</h2>
    {plan.data.items.map((line, index) => {
      const item = items[line.defectId]
      const name = plan.data.defects?.find(record => sameId(record.defectId, line.defectId))?.defectCode ?? 'Lỗi ' + (index + 1)
      const update = (decision: PlanDecision['decision'], reason: string | null) =>
        setItems(previous => ({ ...previous, [line.defectId]: { defectId: line.defectId, decision, reason } }))
      return <fieldset className="grid gap-2" key={line.defectId}>
        <legend>{name} · {line.method}</legend>
        <label>Kết luận <select className="rg-input" value={item?.decision ?? ''} disabled={command.pending} required
          onChange={event => update(event.target.value as PlanDecision['decision'], null)}>
          <option value="" disabled>Chọn kết luận</option><option value="PASS">Đạt</option><option value="RETURN">Trả lại</option>
        </select></label>
        {item?.decision === 'RETURN' && <label className="grid gap-1">Lý do trả <textarea className="rg-input" required
          value={item.reason ?? ''} disabled={command.pending} onChange={event => update('RETURN', event.target.value)} /></label>}
      </fieldset>
    })}
    {decisions.some(row => row.decision === 'RETURN') && <p role="status">Có dòng trả lại. Quyết định sẽ trả toàn bộ đợt.</p>}
    <OperationalError error={command.error} fieldAliases={packageErrors} />
    {command.message && <p role="status">{command.message}</p>}
    <Button type="submit" disabled={!eligible || command.pending}>Gửi quyết định</Button>
  </form>
}

export function PackageDispatch({ plan, value, read, onTask }: {
  plan: Versioned<PackagePlan>; value: PackageScope; read: () => Promise<unknown>; onTask: (value: CrewTaskDetail) => void
}) {
  const { projectId, scope } = value
  const [crewId, setCrewId] = useState(''), [typed, setTyped] = useState(''), [search, setSearch] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const command = useOperationalCommand(scope)
  const routeId = plan.data.routeId
  const policy = useQuery({ queryKey: ['pm13-policy', ...scope, projectId],
    queryFn: ({ signal }) => pm13Field.policy(projectId, signal), retry: false })
  const locks = useQuery({ queryKey: ['pm13-route-task-lock', ...scope, projectId, routeId],
    queryFn: ({ signal }) => pm13Field.crewTasks(projectId, routeId, signal), retry: false })
  const crews = useOperationalPages(['pm13-assignees', ...scope, projectId, routeId, search], true,
    (cursor, signal) => personnelService.fetchOperationalAssignees(projectId, { routeId, role: 'CREW', cursor, search, sort: 'name', limit: 20 }, signal), row => row.userId)
  const revisionId = policy.data?.current?.revisionId
  const eligible = !!plan.etag && plan.data.items.every(row => row.feasible) && policy.isSuccess && policy.data.ready && isOperationalId(revisionId) &&
    locks.isSuccess && locks.data.heldByTaskId == null && !crews.isError && crews.rows.some(row => sameId(crewId, row.userId)) && !!endsAt
  function submit() {
    if (!eligible || !isOperationalId(revisionId)) return
    let receipt: CrewTaskDetail | undefined
    void command.run(JSON.stringify([plan.data.planRevisionId, revisionId, crewId, endsAt]), async (key, replay) => {
      const deadline = operationalDeadline(endsAt, replay)
      if (!replay) {
        const [fresh, nextPolicy, nextLock] = await Promise.all([
          pm13Packages.plan(projectId, plan.data.packageId), policy.refetch({ throwOnError: true }), locks.refetch({ throwOnError: true }),
        ])
        if (fresh.etag !== plan.etag || fresh.data.state !== 'APPROVED' || !nextLock.data || nextLock.data.heldByTaskId != null ||
          !nextPolicy.data?.ready || !sameId(nextPolicy.data.current?.revisionId, revisionId)) {
          throw new Error('Phiên bản phương án, chính sách hoặc khóa tuyến đã thay đổi.')
        }
      }
      receipt = await pm13Packages.dispatch(projectId, plan, { crewId, expectedRevisionId: revisionId, endsAt: deadline, heldByTaskId: locks.data?.heldByTaskId }, key)
    }, async () => {
      if (receipt) onTask(await pm13Packages.readDispatchedTask(projectId, plan.data, receipt))
      await read()
    }, 'Đã giao một nhiệm vụ cho đợt sửa chữa.')
  }
  return <form className={packageCard} onSubmit={event => { event.preventDefault(); submit() }}>
    <h2 className="font-semibold">Giao cả đợt cho một đội</h2>
    {policy.isSuccess && !policy.data.ready && <p role="alert">Chính sách chưa đủ điều kiện giao.</p>}
    {locks.data?.heldByTaskId && <p role="alert">Tuyến đang có nhiệm vụ giữ khóa.</p>}
    <OperationalError error={policy.error} retry={() => void policy.refetch()} />
    <OperationalError error={locks.error} retry={() => void locks.refetch()} />
    <OperationalError error={crews.error} retry={() => void crews.refetch()} />
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1">Tìm đội <input className="rg-input" value={typed} maxLength={255} onChange={event => setTyped(event.target.value)} /></label>
      <Button type="button" variant="secondary" onClick={() => { setCrewId(''); setSearch(typed.trim()) }}>Tìm</Button>
    </div>
    <label>Đội <select className="rg-input" value={crewId} required disabled={command.pending} onChange={event => setCrewId(event.target.value)}>
      <option value="">Chọn đội</option>{crews.rows.map(row => <option key={row.userId} value={row.userId}>{row.displayName}</option>)}
    </select></label>
    <OperationalPaging loading={crews.isFetchingNextPage} next={crews.hasNextPage} more={() => void crews.fetchNextPage()} />
    <label className="grid gap-1">Hạn hoàn thành (giờ Việt Nam)
      <input type="datetime-local" className="rg-input max-w-sm" required value={endsAt} disabled={command.pending} onChange={event => setEndsAt(event.target.value)} />
    </label>
    <OperationalError error={command.error} fieldAliases={packageErrors} />
    {command.message && <p role="status">{command.message}</p>}
    <Button type="submit" disabled={!eligible || command.pending}>Giao nhiệm vụ</Button>
  </form>
}

export function PackageAttempt({ row, name, value, execution, read, review }: {
  row: AttemptRow; name: string; value: PackageScope; execution: PackageExecution; read: () => Promise<unknown>; review?: boolean
}) {
  const [decision, setDecision] = useState<AttemptDecision>('ACCEPT')
  const [reason, setReason] = useState(''), [endsAt, setEndsAt] = useState('')
  const [photos, setPhotos] = useState(false)
  const command = useOperationalCommand(value.scope)
  const can = review && row.canReview === true && row.inherited === false && !!row.version && isOperationalId(row.attemptId) &&
    execution.normalReviewReady && row.round === execution.round
  const groups = [{ title: 'Ảnh trước sửa', ids: row.beforeFileIds }, { title: 'Ảnh sau sửa', ids: row.afterFileIds }]
  return <article className={packageCard}>
    <h3 className="font-medium">{name} · {operationalState(row.state)}</h3>
    {row.inherited && <p className="text-sm">Đã đạt ở vòng trước, giữ nguyên kết quả.</p>}
    {row.reason && <p className="text-sm">{row.reason}</p>}
    {row.timing && <p className="text-sm">Nhận lúc {operationalTime(row.timing.receivedAt)}{row.timing.workLate ? ' · Hoàn thành sau hạn' : ''}{row.timing.syncLate ? ' · Đồng bộ sau hạn' : ''}</p>}
    {row.gpsStatus && <p className="text-sm">GPS {row.gpsStatus}{row.distanceM != null ? ' · ' + row.distanceM + ' m' : ''}</p>}
    <Button size="sm" variant="secondary" onClick={() => setPhotos(previous => !previous)}>{photos ? 'Ẩn ảnh' : 'Đối chiếu ảnh'}</Button>
    {photos && <div className="grid grid-cols-2 gap-3">{groups.map(group => {
      const refs = scopedEvidence(group.ids?.map(fileId => ({ fileId })), row.evidenceRefs, false)
      return <section key={group.title} className="space-y-2"><h4>{group.title}</h4>{refs.length ? refs.map((ref, index) =>
        <OperationalEvidence key={ref.fileId + ':' + ref.sourceId} projectId={value.projectId} refValue={ref} label={group.title + ' ' + (index + 1)} />
      ) : <p className="text-sm">Chưa có ảnh được xác nhận.</p>}</section>
    })}</div>}
    {can && <form className="grid gap-2" onSubmit={event => {
      event.preventDefault()
      if (!row.attemptId) return
      void command.run(JSON.stringify([row.attemptId, row.version, decision, reason.trim(), endsAt]), (key, replay) => {
        const input = { decision, ...(reason.trim() ? { reason: reason.trim() } : {}), ...(endsAt ? { nextEndsAt: operationalDeadline(endsAt, replay) } : {}) }
        return pm13Packages.review(value.projectId, execution, row.attemptId!, input, key)
      }, read, 'Đã cập nhật kết luận lượt nộp.')
    }}>
      <label>Kết luận <select className="rg-input" value={decision} disabled={command.pending} onChange={event => setDecision(event.target.value as AttemptDecision)}>
        <option value="ACCEPT">Đạt</option><option value="REWORK">Làm lại</option><option value="VERIFY_AGAIN">Xác minh lại</option>
      </select></label>
      {decision !== 'ACCEPT' && <label className="grid gap-1">Lý do <textarea required className="rg-input" value={reason} onChange={event => setReason(event.target.value)} /></label>}
      <label>Hạn vòng mới nếu cần (giờ Việt Nam)
        <input type="datetime-local" className="rg-input" value={endsAt} onChange={event => setEndsAt(event.target.value)} />
      </label>
      <OperationalError error={command.error} fieldAliases={packageErrors} />
      {command.message && <p role="status">{command.message}</p>}
      <Button type="submit" size="sm" disabled={command.pending || (decision !== 'ACCEPT' && !reason.trim())}>Gửi kết luận lượt nộp</Button>
    </form>}
  </article>
}
