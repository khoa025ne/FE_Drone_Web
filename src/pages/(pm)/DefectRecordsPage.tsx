import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { X, ExternalLink, Search } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { EmptyState, ErrorState, SkeletonLayout } from '../../components/ui/StateBlocks'
import { Button } from '../../components/arc/button/button'
import { useAuthStore } from '../../store/authStore'
import { RoleCode } from '../../types/enums'
import { projectCatalogQuery } from '../../api/services/projectQueries'
import { listOperationalRoutes } from '../../api/services/operationalRouteService'
import {
  isValidUuid,
  listOperationsDefects,
  type OperationsDefectItem,
} from '../../api/services/defectRecordsService'
import { pm13Operations } from '../../api/services/pm13OperationsService'
import { OperationalEvidence } from './field-tasks/OperationalEvidence'
import { formatDisplayCode } from '../../utils/displayCodes'
import { operationalState, operationalTime } from './field-tasks/OperationalControls'
import { localizeDefectType } from '../(sup)/system-control/DefectTypeAdminPanel'

type DrawerTab = 'overview' | 'progress' | 'evidence' | 'reports' | 'history'

const DEFECT_STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'VERIFIED', label: 'Đã xác minh (VERIFIED)' },
  { value: 'RESOLVED', label: 'Đã xử lý (RESOLVED)' },
  { value: 'CLOSED', label: 'Đã đóng (CLOSED)' },
]

const DEFECT_TYPE_OPTIONS = [
  { value: '', label: 'Tất cả loại lỗi' },
  { value: 'POTHOLE', label: 'Ổ gà' },
  { value: 'ALLIGATOR_CRACK', label: 'Nứt da cá sấu' },
  { value: 'LONGITUDINAL_CRACK', label: 'Nứt dọc mặt đường' },
  { value: 'TRANSVERSE_CRACK', label: 'Nứt ngang mặt đường' },
  { value: 'OBLIQUE_CRACK', label: 'Nứt xiên mặt đường' },
  { value: 'REPAIR_PATCH', label: 'Vết vá sửa chữa hiện hữu' },
]

const SEVERITY_OPTIONS = [
  { value: '', label: 'Tất cả mức độ' },
  { value: 'CRITICAL', label: 'Nghiêm trọng' },
  { value: 'HIGH', label: 'Cao' },
  { value: 'MEDIUM', label: 'Trung bình' },
  { value: 'LOW', label: 'Thấp' },
]

const DRAWER_TABS: { id: DrawerTab; label: string }[] = [
  { id: 'overview', label: 'Tổng quan' },
  { id: 'progress', label: 'Tiến độ' },
  { id: 'evidence', label: 'Minh chứng' },
  { id: 'reports', label: 'Phản ánh liên quan' },
  { id: 'history', label: 'Lịch sử' },
]

export const DefectRecordsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user)
  const authEpoch = useAuthStore((s) => s.authEpoch)
  const [params, setParams] = useSearchParams()
  const isSup = user?.role === RoleCode.SUPERVISOR
  const isPm = user?.role === RoleCode.PROJECT_MANAGER
  const basePath = isSup ? '/sup' : '/pm'
  const authorized = isPm || isSup

  const catalog = useQuery({
    ...projectCatalogQuery(authEpoch, user?.id, user?.role),
    enabled: authorized && Boolean(user?.id),
    retry: false,
  })

  const projects = catalog.isSuccess ? catalog.data : []
  const requestedProjectId = params.get('projectId') ?? ''
  const selectedProject = useMemo(() => {
    if (requestedProjectId) {
      return projects.find((p) => p.id.toLowerCase() === requestedProjectId.toLowerCase()) ?? null
    }
    return projects.length === 1 ? projects[0] : null
  }, [projects, requestedProjectId])

  const projectId = selectedProject?.id ?? ''
  const unauthorizedProject = Boolean(requestedProjectId && catalog.isSuccess && !selectedProject)

  const [typedSearch, setTypedSearch] = useState(params.get('search') ?? '')
  const search = params.get('search') ?? ''
  const status = params.get('status') ?? ''
  const defectTypeCode = params.get('defectTypeCode') ?? ''
  const severity = params.get('severity') ?? ''
  const routeId = params.get('routeId') ?? ''
  const sort = params.get('sort') ?? ''
  const selectedDefectId = params.get('defectId') ?? ''
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview')
  const triggerRef = useRef<HTMLElement | null>(null)

  const routesQuery = useQuery({
    queryKey: ['defect-records-routes', authEpoch, user?.id, user?.role, projectId],
    queryFn: ({ signal }) => listOperationalRoutes(projectId, { limit: 100 }, signal),
    enabled: authorized && Boolean(projectId),
    retry: false,
  })

  const defectsQuery = useInfiniteQuery({
    queryKey: ['defect-records-list', authEpoch, user?.id, user?.role, projectId, search, status, defectTypeCode, severity, routeId, sort],
    queryFn: ({ pageParam, signal }) =>
      listOperationsDefects(
        projectId,
        {
          search: search || undefined,
          status: status || undefined,
          defectTypeCode: defectTypeCode || undefined,
          severity: severity || undefined,
          routeId: routeId || undefined,
          sort: sort || undefined,
          limit: 25,
          cursor: pageParam,
        },
        signal,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage, _pages, _lastParam, allParams) =>
      lastPage.nextCursor && !allParams.includes(lastPage.nextCursor) ? lastPage.nextCursor : undefined,
    enabled: authorized && Boolean(projectId),
    retry: false,
  })

  const rows = useMemo(
    () => (defectsQuery.isError ? [] : defectsQuery.data?.pages.flatMap((p) => p.items) ?? []),
    [defectsQuery.data, defectsQuery.isError],
  )

  const selectedDefect = useMemo(
    () => (selectedDefectId ? rows.find((r) => r.defectId.toLowerCase() === selectedDefectId.toLowerCase()) ?? null : null),
    [rows, selectedDefectId],
  )

  // Lazy-load linked packages/results only when drawer is open on progress tab
  const linkedPackagesQuery = useQuery({
    queryKey: ['defect-record-packages', authEpoch, user?.id, user?.role, projectId, selectedDefectId],
    queryFn: ({ signal }) => pm13Operations.packages(projectId, { defectId: selectedDefectId, limit: 25 }, signal),
    enabled: authorized && Boolean(projectId && isValidUuid(selectedDefectId) && activeTab === 'progress'),
    retry: false,
  })

  const linkedResultsQuery = useQuery({
    queryKey: ['defect-record-results', authEpoch, user?.id, user?.role, projectId, selectedDefectId],
    queryFn: ({ signal }) => pm13Operations.results(projectId, { defectId: selectedDefectId, limit: 25 }, signal),
    enabled: authorized && Boolean(projectId && isValidUuid(selectedDefectId) && activeTab === 'progress'),
    retry: false,
  })

  const updateQuery = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true, preventScrollReset: true })
  }

  const openDrawer = (defect: OperationsDefectItem, el: HTMLElement | null) => {
    triggerRef.current = el
    setActiveTab('overview')
    updateQuery({ defectId: defect.defectId })
  }

  const closeDrawer = () => {
    updateQuery({ defectId: null })
    setTimeout(() => triggerRef.current?.focus?.(), 0)
  }

  useEffect(() => {
    if (!selectedDefectId) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedDefectId])

  if (!authorized) {
    return <EmptyState title="Không có quyền truy cập Hồ sơ lỗi" />
  }

  return (
    <div className="min-w-0 space-y-4 pb-8" data-testid="defect-records-page">
      <PageHeader
        title="Hồ sơ lỗi"
        subtitle="Tra cứu danh sách hư hỏng đã xác minh theo dự án (chỉ đọc; mở chi tiết ngay trong ngăn kéo)."
      />

      {catalog.isPending && <SkeletonLayout variant="table" />}
      {catalog.isError && (
        <ErrorState message="Không tải được danh sách dự án được phân quyền." onRetry={() => void catalog.refetch()} />
      )}

      {catalog.isSuccess && (
        <section className="rg-holo-card space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
            <label className="grid gap-1 text-xs font-medium lg:col-span-2">
              Dự án (bắt buộc theo phạm vi quyền)
              <select
                aria-label="Chọn dự án Hồ sơ lỗi"
                className="rg-input"
                value={projectId}
                onChange={(e) => {
                  setTypedSearch('')
                  updateQuery({
                    projectId: e.target.value || null,
                    routeId: null,
                    defectId: null,
                    search: null,
                    sort: null,
                  })
                }}
              >
                <option value="">-- Chọn dự án --</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code ? `${p.code} · ${p.name}` : p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-xs font-medium">
              Trạng thái
              <select
                aria-label="Lọc trạng thái lỗi"
                className="rg-input"
                value={status}
                disabled={!projectId}
                onChange={(e) => updateQuery({ status: e.target.value || null })}
              >
                {DEFECT_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-xs font-medium">
              Loại hư hỏng
              <select
                aria-label="Lọc loại hư hỏng"
                className="rg-input"
                value={defectTypeCode}
                disabled={!projectId}
                onChange={(e) => updateQuery({ defectTypeCode: e.target.value || null })}
              >
                {DEFECT_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-xs font-medium">
              Mức độ
              <select
                aria-label="Lọc mức độ"
                className="rg-input"
                value={severity}
                disabled={!projectId}
                onChange={(e) => updateQuery({ severity: e.target.value || null })}
              >
                {SEVERITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-xs font-medium">
              Tuyến R4
              <select
                aria-label="Lọc theo tuyến"
                className="rg-input"
                value={routeId}
                disabled={!projectId || !routesQuery.isSuccess}
                onChange={(e) =>
                  updateQuery({
                    routeId: e.target.value || null,
                    sort: !e.target.value && sort === 'fromM' ? null : sort || null,
                  })
                }
              >
                <option value="">Tất cả tuyến</option>
                {(routesQuery.data?.items ?? []).map((r) => (
                  <option key={r.routeId} value={r.routeId}>
                    {r.sections.map((s) => s.name || s.code).filter(Boolean).join(' · ') || r.routeId.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              updateQuery({ search: typedSearch.trim() || null })
            }}
          >
            <label className="grid flex-1 min-w-[200px] gap-1 text-xs font-medium">
              Tìm kiếm phía máy chủ (mã lỗi / từ khóa)
              <div className="flex gap-2">
                <input
                  aria-label="Tìm kiếm Hồ sơ lỗi"
                  className="rg-input flex-1"
                  placeholder="Nhập mã 5 ký tự hoặc từ khóa…"
                  value={typedSearch}
                  disabled={!projectId}
                  maxLength={120}
                  onChange={(e) => setTypedSearch(e.target.value)}
                />
                <Button type="submit" variant="secondary" disabled={!projectId}>
                  <Search className="h-4 w-4 mr-1" />
                  Tìm
                </Button>
              </div>
            </label>

            <label className="grid gap-1 text-xs font-medium">
              Sắp xếp
              <select
                aria-label="Sắp xếp Hồ sơ lỗi"
                className="rg-input"
                value={sort}
                disabled={!projectId}
                onChange={(e) => updateQuery({ sort: e.target.value || null })}
              >
                <option value="">Mặc định máy chủ</option>
                <option value="newest">Mới nhất</option>
                <option value="oldest">Cũ nhất</option>
                {routeId && <option value="fromM">Theo lý trình tuyến (fromM)</option>}
              </select>
            </label>
          </form>
        </section>
      )}

      {unauthorizedProject && (
        <ErrorState message="Dự án trong liên kết không nằm trong phạm vi phân quyền của tài khoản hiện tại." />
      )}

      {!unauthorizedProject && catalog.isSuccess && !projectId && (
        <EmptyState title="Chọn một dự án để tra cứu Hồ sơ lỗi" />
      )}

      {projectId && defectsQuery.isPending && <SkeletonLayout variant="table" />}
      {projectId && defectsQuery.isError && (
        <ErrorState
          message="Không tải được danh sách Hồ sơ lỗi từ máy chủ."
          onRetry={() => void defectsQuery.refetch()}
        />
      )}

      {projectId && defectsQuery.isSuccess && rows.length === 0 && (
        <EmptyState title="Chưa có hồ sơ lỗi nào khớp bộ lọc hiện tại." />
      )}

      {projectId && rows.length > 0 && (
        <section className="rg-holo-card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--text-muted)]">
                <th className="px-4 py-3">Mã lỗi</th>
                <th className="px-4 py-3">Loại hư hỏng</th>
                <th className="px-4 py-3">Mức độ</th>
                <th className="px-4 py-3">Tuyến / Lý trình</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Cập nhật</th>
                <th className="px-4 py-3">Gói / Nhiệm vụ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((row) => {
                const loc = localizeDefectType(row.defectTypeCode ?? '', row.typeName, null)
                const isSelected = row.defectId.toLowerCase() === selectedDefectId.toLowerCase()
                return (
                  <tr
                    key={row.defectId}
                    tabIndex={0}
                    role="button"
                    aria-pressed={isSelected}
                    className={`cursor-pointer transition-colors hover:bg-[var(--surface-subtle)] ${isSelected ? 'bg-[var(--surface-subtle)]' : ''}`}
                    onClick={(e) => openDrawer(row, e.currentTarget)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openDrawer(row, e.currentTarget)
                      }
                    }}
                  >
                    <td className="px-4 py-3 font-mono font-semibold">
                      {formatDisplayCode(row.defectCode)}
                    </td>
                    <td className="px-4 py-3">{loc.name || 'Chưa có dữ liệu'}</td>
                    <td className="px-4 py-3">{row.severity || 'Chưa có dữ liệu'}</td>
                    <td className="px-4 py-3 text-xs">
                      {row.routeName || (row.fromM != null ? `Km ${(row.fromM / 1000).toFixed(3)}` : 'Chưa có dữ liệu')}
                    </td>
                    <td className="px-4 py-3">{operationalState(row.status)}</td>
                    <td className="px-4 py-3 text-xs">{operationalTime(row.updatedAt ?? row.reportedAt)}</td>
                    <td className="px-4 py-3 text-xs font-mono">
                      {[
                        row.packageCode ? `Gói ${formatDisplayCode(row.packageCode)}` : null,
                        row.heldByTaskCode ? `Việc ${formatDisplayCode(row.heldByTaskCode)}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Chưa có dữ liệu'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {defectsQuery.hasNextPage && (
            <div className="p-3 border-t border-[var(--border)]">
              <Button
                size="sm"
                variant="secondary"
                disabled={defectsQuery.isFetchingNextPage}
                onClick={() => void defectsQuery.fetchNextPage()}
              >
                {defectsQuery.isFetchingNextPage ? 'Đang tải thêm…' : 'Tải thêm hồ sơ lỗi'}
              </Button>
            </div>
          )}
        </section>
      )}

      {selectedDefectId && projectId && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết Hồ sơ lỗi"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawer()
          }}
        >
          <aside className="flex h-full w-full max-w-2xl flex-col bg-[var(--surface-card)] shadow-2xl border-l border-[var(--border)]">
            <header className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
              <div>
                <h2 className="text-base font-bold">
                  Hồ sơ lỗi · {formatDisplayCode(selectedDefect?.defectCode)}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Chỉ đọc · {selectedProject?.name ?? 'Dự án'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng ngăn kéo Hồ sơ lỗi"
                className="rg-btn p-2"
                onClick={closeDrawer}
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <nav className="flex flex-wrap gap-1 border-b border-[var(--border)] px-4 py-2" aria-label="Tab chi tiết Hồ sơ lỗi">
              {DRAWER_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    activeTab === t.id
                      ? '[background:var(--cta-bg)] text-[var(--cta-fg)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                  onClick={() => setActiveTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </nav>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
              {!isValidUuid(selectedDefectId) && (
                <p role="alert" className="text-[var(--danger)]">Định danh lỗi trong liên kết không hợp lệ.</p>
              )}

              {activeTab === 'overview' && (
                <div className="space-y-3">
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div><dt className="text-[var(--text-muted)]">Mã lỗi</dt><dd className="font-mono font-semibold">{formatDisplayCode(selectedDefect?.defectCode)}</dd></div>
                    <div><dt className="text-[var(--text-muted)]">Trạng thái</dt><dd>{operationalState(selectedDefect?.status)}</dd></div>
                    <div><dt className="text-[var(--text-muted)]">Loại hư hỏng</dt><dd>{localizeDefectType(selectedDefect?.defectTypeCode ?? '', selectedDefect?.typeName, null).name || 'Chưa có dữ liệu'}</dd></div>
                    <div><dt className="text-[var(--text-muted)]">Mức độ</dt><dd>{selectedDefect?.severity || 'Chưa có dữ liệu'}</dd></div>
                    <div><dt className="text-[var(--text-muted)]">Tọa độ GPS</dt><dd>{selectedDefect?.point ? `${selectedDefect.point.latitude.toFixed(6)}, ${selectedDefect.point.longitude.toFixed(6)}` : 'Chưa có dữ liệu'}</dd></div>
                    <div><dt className="text-[var(--text-muted)]">Thời điểm ghi nhận</dt><dd>{operationalTime(selectedDefect?.reportedAt)}</dd></div>
                  </dl>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border)]">
                    {isPm && isValidUuid(selectedDefectId) && (
                      <Link className="rg-btn text-xs inline-flex items-center gap-1" to={`/pm/defects/${selectedDefectId}/verify?projectId=${projectId}`}>
                        Mở màn xác minh <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    )}
                    {selectedDefect?.packageId && isValidUuid(selectedDefect.packageId) && (
                      <Link className="rg-btn text-xs inline-flex items-center gap-1" to={`${basePath}/proposals/${selectedDefect.packageId}?projectId=${projectId}&source=operations`}>
                        Mở gói sửa chữa <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    )}
                    {selectedDefect?.heldByTaskId && isValidUuid(selectedDefect.heldByTaskId) && (
                      <Link className="rg-btn text-xs inline-flex items-center gap-1" to={`${basePath}/field-tasks?projectId=${projectId}&taskId=${selectedDefect.heldByTaskId}`}>
                        Mở nhiệm vụ hiện trường <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'progress' && (
                <div className="space-y-3">
                  <h3 className="font-semibold">Gói sửa chữa liên kết</h3>
                  {linkedPackagesQuery.isPending && <p role="status">Đang tải gói sửa chữa…</p>}
                  {linkedPackagesQuery.isError && <p role="alert" className="text-[var(--danger)]">Chưa đọc được thông tin gói sửa chữa hoặc không có quyền.</p>}
                  {linkedPackagesQuery.isSuccess && linkedPackagesQuery.data.items.length === 0 && <p className="text-xs text-[var(--text-muted)]">Chưa có dữ liệu gói sửa chữa.</p>}
                  {linkedPackagesQuery.isSuccess && linkedPackagesQuery.data.items.length > 0 && (
                    <ul className="space-y-2">
                      {linkedPackagesQuery.data.items.map((pkg) => (
                        <li key={pkg.packageId} className="rounded-lg border border-[var(--border)] p-3 flex items-center justify-between gap-2">
                          <span>Gói <strong className="font-mono">{formatDisplayCode(pkg.packageCode)}</strong> · {operationalState(pkg.state, 'proposal')}</span>
                          <Link className="text-xs underline" to={`${basePath}/proposals/${pkg.packageId}?projectId=${projectId}&source=operations`}>Mở gói</Link>
                        </li>
                      ))}
                    </ul>
                  )}

                  <h3 className="font-semibold pt-2">Kết quả hiện trường liên kết</h3>
                  {linkedResultsQuery.isPending && <p role="status">Đang tải kết quả hiện trường…</p>}
                  {linkedResultsQuery.isError && <p role="alert" className="text-[var(--danger)]">Chưa đọc được kết quả hiện trường hoặc không có quyền.</p>}
                  {linkedResultsQuery.isSuccess && linkedResultsQuery.data.items.length === 0 && <p className="text-xs text-[var(--text-muted)]">Chưa có dữ liệu kết quả hiện trường.</p>}
                  {linkedResultsQuery.isSuccess && linkedResultsQuery.data.items.length > 0 && (
                    <ul className="space-y-2">
                      {linkedResultsQuery.data.items.map((res) => (
                        <li key={res.resultId} className="rounded-lg border border-[var(--border)] p-3">
                          Kết quả <strong className="font-mono">{formatDisplayCode(res.resultCode)}</strong> · {operationalState(res.state)} · {operationalTime(res.receivedAt)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {activeTab === 'evidence' && (
                <div className="space-y-3">
                  {!selectedDefect?.evidenceRefs?.length ? (
                    <p className="text-xs text-[var(--text-muted)]">Chưa có dữ liệu minh chứng trực tiếp trong danh sách này.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {selectedDefect.evidenceRefs.map((ref, idx) => (
                        <OperationalEvidence
                          key={`${ref.fileId}:${ref.sourceId}`}
                          projectId={projectId}
                          refValue={ref}
                          preview
                          label={`Minh chứng ${idx + 1}`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'reports' && (
                <div className="space-y-2">
                  {!selectedDefect?.caseIds?.length ? (
                    <p className="text-xs text-[var(--text-muted)]">Chưa có phản ánh liên quan được máy chủ liên kết.</p>
                  ) : (
                    <ul className="space-y-2">
                      {selectedDefect.caseIds.map((caseId) => (
                        <li key={caseId} className="rounded-lg border border-[var(--border)] p-3 flex items-center justify-between">
                          <span className="font-mono text-xs">Case UUID: {caseId}</span>
                          <Link className="text-xs underline" to={`${basePath}/${isSup ? 'cases' : 'ai-inbox'}?projectId=${projectId}&caseId=${caseId}`}>
                            Mở hộp thư tiếp nhận
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {activeTab === 'history' && (
                <div className="space-y-2 text-xs">
                  <p>Thời điểm ghi nhận: <strong>{operationalTime(selectedDefect?.reportedAt)}</strong></p>
                  <p>Cập nhật gần nhất: <strong>{operationalTime(selectedDefect?.updatedAt)}</strong></p>
                  <p className="text-[var(--text-muted)]">
                    Lịch sử chi tiết theo dòng thời gian dự án có thể xem đầy đủ tại{' '}
                    <Link className="underline" to={`${basePath}/project-timeline?projectId=${projectId}`}>Nhật ký tiến độ dự án</Link>.
                  </p>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
