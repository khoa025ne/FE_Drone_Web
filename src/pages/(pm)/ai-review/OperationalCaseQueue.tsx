import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Button as ArcButton } from '@/components/arc/button/button'
import { caseIntakeError } from './useCaseIntake'
import { readOperationalCaseInbox, type RoutingInboxRow, type VerificationInboxRow } from '../../../api/services/operationalCaseInboxService'
import { useAuthStore } from '../../../store/authStore'
import { drawerStatus, formatCaseDate } from './drawerPresentation'
import type { CaseProjectOption } from '../../../api/services/triageService'

export function OperationalCaseQueue({ supervisor, projects, projectId, history, search, loadingProjects, error, chooseProject, select, changeSearch, changeHistory, retryProjects }: {
  supervisor: boolean
  projects: CaseProjectOption[]
  projectId: string
  history: 'ACTIVE' | 'HISTORICAL' | 'ALL'
  search: string
  loadingProjects: boolean
  error: string
  chooseProject: (value: string) => void
  select: (row: RoutingInboxRow | VerificationInboxRow) => void
  changeSearch: (value: string) => void
  changeHistory: (value: string) => void
  retryProjects: () => void
}) {
  const { authEpoch, user } = useAuthStore()
  const selected = projects.find(project => project.id === projectId)
  const enabled = supervisor || !!selected
  const [draft, setDraft] = useState(search)
  const query = useInfiniteQuery({
    queryKey: ['operational-case-inbox', authEpoch, user?.id, user?.role, selected?.id, history, search] as const,
    queryFn: ({ pageParam, signal }) => readOperationalCaseInbox(supervisor ? undefined : selected!.id,
      { cursor: pageParam, history, search }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page, _pages, _param, seen) => page.nextCursor && !seen.includes(page.nextCursor) ? page.nextCursor : undefined,
    enabled,
  })
  const rows = query.isError ? [] : query.data?.pages.flatMap(page => page.items) ?? []
  return <section aria-label={supervisor ? 'Hàng chờ điều phối' : 'Hàng chờ xác minh'} className="rg-holo-card min-w-0 space-y-4 p-4">
    <div className="flex flex-wrap items-end gap-3">
      {!supervisor && <label className="text-sm">
        <span className="block font-semibold">Dự án</span>
        <select value={selected?.id || ''} onChange={event => chooseProject(event.target.value)} disabled={loadingProjects} className="rg-input mt-1">
          <option value="">{loadingProjects ? 'Đang tải dự án…' : 'Chọn dự án'}</option>
          {projects.map(project => <option key={project.id} value={project.id}>{project.code} · {project.name}</option>)}
        </select>
      </label>}
      {!supervisor && <label className="text-sm">
        <span className="block font-semibold">Phạm vi xác minh</span>
        <select className="rg-input mt-1" value={history} onChange={event => changeHistory(event.target.value)}>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="HISTORICAL">Lịch sử</option>
          <option value="ALL">Tất cả</option>
        </select>
      </label>}
      <form onSubmit={event => { event.preventDefault(); changeSearch(draft.trim()) }} className="flex flex-1 min-w-48 gap-2">
        <input type="search" value={draft} onChange={event => setDraft(event.target.value)}
          className="rg-input flex-1 min-w-0" aria-label="Tìm hồ sơ hoặc phản ánh" placeholder="Mã hồ sơ, mã phản ánh hoặc UUID" />
        <ArcButton type="submit" variant="secondary" size="sm">Tìm</ArcButton>
      </form>
    </div>
    {!!error && !supervisor && <p role="alert">{error} <button className="underline" onClick={retryProjects}>Thử lại</button></p>}
    {!supervisor && !enabled && !loadingProjects && !error && <p className="text-sm">Chọn dự án để xem các điểm chờ xác minh.</p>}
    {enabled && query.isPending && <p role="status" className="text-sm">Đang tải hàng chờ…</p>}
    {enabled && query.isError && <p role="alert" className="text-sm">{caseIntakeError(query.error)} <button className="underline" onClick={() => { void query.refetch() }}>Thử lại</button></p>}
    {enabled && query.isSuccess && rows.length === 0 && <p className="text-sm">Không có hồ sơ phù hợp trong hàng chờ.</p>}
    {rows.length > 0 && <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-sm">
        <thead><tr className="border-b border-[var(--border)]"><th className="p-2">Hồ sơ</th><th className="p-2">Phản ánh</th><th className="p-2">Trạng thái</th><th className="p-2">Thời gian vào hàng chờ</th></tr></thead>
        <tbody>{rows.map(row => <tr key={`${row.caseId}:${row.reportId}:${'pointId' in row ? row.pointId : ''}`} className="border-b border-[var(--border-subtle)]">
          <td className="p-2"><button type="button" className="rg-btn font-semibold text-[var(--accent-ink)]" onClick={() => select(row)}>{row.caseCode || 'Mở hồ sơ'}</button></td>
          <td className="p-2">{row.reportCode || 'Phản ánh'}</td>
          <td className="p-2">{'pointId' in row ? row.isHistorical ? 'Lịch sử' : row.ready ? 'Sẵn sàng xác minh' : drawerStatus(row.status) : 'Chờ điều phối'}</td>
          <td className="p-2">{formatCaseDate(row.queuedAt)}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {query.hasNextPage && <ArcButton type="button" variant="secondary" size="sm" disabled={query.isFetching} onClick={() => { void query.fetchNextPage() }}>Tải thêm hồ sơ</ArcButton>}
  </section>
}
