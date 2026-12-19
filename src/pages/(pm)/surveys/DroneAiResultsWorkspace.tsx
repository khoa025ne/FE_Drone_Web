import { useState, type FormEvent } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, ExternalLink } from 'lucide-react'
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
import { DroneWorkspaceTabs } from './DroneWorkspaceTabs'

const inputClass = 'min-h-10 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 text-sm text-[var(--foreground)]'

function AiSearch({ initial, onSearch }: { initial: string; onSearch: (search: string) => void }) {
  const [value, setValue] = useState(initial)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSearch(value.trim())
  }
  return (
    <form className="flex min-w-0 flex-wrap items-end gap-2" role="search" onSubmit={submit}>
      <label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold text-[var(--text-secondary)]">
        Tìm theo đợt bay nguồn / Operator
        <input
          className={inputClass}
          type="search"
          maxLength={80}
          placeholder="Nhập mã đợt bay hoặc tên Operator"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <button type="submit" className="rg-btn h-10">Tìm</button>
    </form>
  )
}

export function DroneAiResultsWorkspace() {
  const user = useAuthStore((s) => s.user)
  const epoch = useAuthStore((s) => s.authEpoch)
  const [params, setParams] = useSearchParams()
  const isPm = user?.role === RoleCode.PROJECT_MANAGER && !user.must_change_password

  const catalog = useQuery({ ...projectCatalogQuery(epoch, user?.id, user?.role), enabled: isPm, retry: false })
  const requested = params.get('projectId') ?? params.get('project') ?? ''
  const projectId = catalog.isSuccess ? requested || (catalog.data.length === 1 ? catalog.data[0].id : '') : ''
  const allowed = isPm && catalog.isSuccess && catalog.data.some((p) => p.id === projectId)
  const search = (params.get('missionSearch') ?? '').trim().slice(0, 80)

  const list = useInfiniteQuery({
    queryKey: ['operational-drone-missions', epoch, user?.id, projectId, search],
    queryFn: ({ signal, pageParam }) => droneMissionService.list(projectId, search, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: (query) => missionDueRefreshDelay(query.state.data?.pages.flatMap((p) => p.items) ?? []),
    enabled: allowed,
    retry: false,
  })
  useRecordProject(allowed ? projectId : undefined)

  const items = Array.from(
    new Map((list.data?.pages.flatMap((p) => p.items) ?? []).map((m) => [m.missionId, m])).values(),
  )

  const update = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set('flightSource', 'ai-results')
        if (key === 'projectId') {
          next.delete('project')
          next.delete('missionSearch')
        }
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

  if (!isPm) return <EmptyState title="Tài khoản không có quyền truy cập kết quả AI của đợt bay" />

  return (
    <div className="min-w-0 space-y-4 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DroneWorkspaceTabs active="ai-results" />
        <Link
          to={allowed ? `/pm/defect-records?projectId=${encodeURIComponent(projectId)}` : '/pm/defect-records'}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] hover:border-[var(--accent)]"
        >
          <span>Mở Kho hồ sơ lỗi đã xác minh</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      <PageHeader
        title="Kết quả AI phát hiện theo đợt bay"
        filters={
          catalog.isSuccess && catalog.data.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-2">
              <RgSelect
                label="Dự án"
                value={allowed ? projectId : ''}
                placeholder="Chọn dự án"
                options={catalog.data.map((p) => ({ value: p.id, label: p.name }))}
                onValueChange={(v) => update('projectId', v)}
              />
              {allowed && (
                <AiSearch
                  key={JSON.stringify([projectId, search])}
                  initial={search}
                  onSearch={(v) => update('missionSearch', v)}
                />
              )}
            </div>
          ) : undefined
        }
      />

      <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
        Kết quả AI phát hiện là ứng viên chờ Chỉ huy trưởng (PM) thẩm định trực tiếp trên video và bản đồ tuyến — tách biệt với phản ánh hiện trường (Report) và chỉ trở thành hồ sơ lỗi nghiệp vụ sau khi được xác nhận hợp lệ.
      </p>

      {catalog.isPending ? (
        <SkeletonLayout variant="grid" />
      ) : catalog.isError ? (
        <ErrorState message={aiApiErrorText(catalog.error)} onRetry={() => void catalog.refetch()} />
      ) : !allowed ? (
        <EmptyState
          title={
            requested
              ? 'Dự án không nằm trong phạm vi được phép'
              : catalog.data.length
                ? 'Chọn dự án để truy cập kết quả AI theo đợt bay'
                : 'Chưa có dự án được phân quyền'
          }
        />
      ) : list.isPending ? (
        <SkeletonLayout variant="grid" />
      ) : list.isError && !list.isFetchNextPageError ? (
        <ErrorState message={aiApiErrorText(list.error)} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title={search ? 'Không tìm thấy đợt bay nguồn phù hợp' : 'Dự án chưa có đợt bay Drone để thẩm định AI'} />
      ) : (
        <div className="rg-holo-card overflow-x-auto rounded-xl">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-[var(--accent-border)] [background:var(--table-head)] text-[11px] font-bold uppercase tracking-wider text-[var(--table-head-text)]">
                <th className="px-3.5 py-2.5">Đợt bay nguồn</th>
                <th className="px-3.5 py-2.5">Operator / Drone</th>
                <th className="px-3.5 py-2.5">Trạng thái đợt bay</th>
                <th className="px-3.5 py-2.5">Nộp đủ lần đầu</th>
                <th className="px-3.5 py-2.5 text-right">Thẩm định AI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--row-border)]">
              {items.map((mission) => (
                <tr
                  key={mission.missionId}
                  className="odd:bg-transparent even:bg-[var(--surface-subtle)]/35 hover:bg-[var(--row-hover)] transition-colors"
                >
                  <td className="px-3.5 py-3 font-mono text-xs font-bold text-[var(--foreground)] whitespace-nowrap">
                    {mission.missionCode || `Chuyến ${mission.missionId.slice(0, 8).toUpperCase()}`}
                  </td>
                  <td className="px-3.5 py-3 text-xs text-[var(--text-secondary)]">
                    <div className="font-medium text-[var(--foreground)]">{mission.operatorName || 'Chưa có tên Operator'}</div>
                    <div>{mission.droneName || 'Chưa có tên Drone'}</div>
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--foreground)] whitespace-nowrap shrink-0">
                        {missionStateLabels[mission.state ?? ''] || 'Chưa rõ trạng thái'}
                      </span>
                      {mission.needsSupplement && (
                        <span className="inline-flex items-center rounded-full border border-[var(--warning-border)] bg-[var(--warning-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning)] whitespace-nowrap shrink-0">
                          Cần bổ sung clip
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3.5 py-3 font-mono text-xs tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                    {formatMissionTimestamp(mission.firstSubmittedAt) ?? 'Chưa nộp đủ'}
                  </td>
                  <td className="px-3.5 py-3 text-right whitespace-nowrap">
                    <Link
                      to={operationalMissionLink(projectId, mission.missionId)}
                      className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold [background:var(--cta-bg)] text-[var(--cta-fg)] hover:[background:var(--cta-hover-bg)] whitespace-nowrap shrink-0"
                    >
                      <span>Mở kết quả AI</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {list.isFetchNextPageError && (
        <p role="alert" className="text-xs text-[var(--danger)]">{aiApiErrorText(list.error)}</p>
      )}
      {(list.hasNextPage || list.isFetchNextPageError) && (
        <button
          type="button"
          className="rg-btn"
          disabled={list.isFetching}
          onClick={() => void list.fetchNextPage()}
        >
          {list.isFetchingNextPage ? 'Đang tải…' : list.isFetchNextPageError ? 'Thử lại' : 'Tải thêm đợt bay'}
        </button>
      )}
    </div>
  )
}
