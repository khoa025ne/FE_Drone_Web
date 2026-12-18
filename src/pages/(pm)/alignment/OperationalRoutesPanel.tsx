import { useEffect } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { getOperationalRoute, listOperationalRoutes, type OperationalRouteListItem } from '../../../api/services/operationalRouteService'
import { useAuthStore } from '../../../store/authStore'
import { operationsSourceLink } from '../../../utils/operationsSourceLink'
import { OperationalRouteMap } from './OperationalRouteMap'

function routeLabel(route: OperationalRouteListItem) {
  return route.sections.map(section => section.name || section.code).filter(Boolean).join(' · ') || 'Tuyến nghiệp vụ'
}

export function OperationalRoutesPanel({ projectId, basePath }: { projectId: string; basePath: string }) {
  const actorId = useAuthStore(state => state.user?.id)
  const epoch = useAuthStore(state => state.authEpoch)
  const [params, setParams] = useSearchParams()
  const routes = useInfiniteQuery({
    queryKey: ['operational-routes', epoch, actorId, projectId],
    queryFn: ({ pageParam, signal }) => listOperationalRoutes(projectId, { limit: 25, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage, _pages, _lastParam, allParams) =>
      lastPage.nextCursor && !allParams.includes(lastPage.nextCursor) ? lastPage.nextCursor : undefined,
    enabled: !!actorId && !!projectId,
  })
  const items = routes.data?.pages.flatMap(page => page.items) ?? []
  const requestedId = params.get('routeId')
  const selectedId = requestedId || items[0]?.routeId
  const listedItem = items.find(item => item.routeId === selectedId)
  const selectedLookup = useQuery({
    queryKey: ['operational-routes', epoch, actorId, projectId, 'selected', requestedId],
    queryFn: async ({ signal }) => {
      const page = await listOperationalRoutes(projectId, { search: requestedId!, limit: 25 }, signal)
      return page.items.find(item => item.routeId === requestedId) ?? null
    },
    enabled: !!actorId && !!projectId && !!requestedId && !listedItem && !routes.isPending,
  })
  const selectedItem = listedItem ?? (!selectedLookup.isError ? selectedLookup.data : undefined)
  const visibleItems = selectedItem && !listedItem ? [selectedItem, ...items] : items
  const geometry = useQuery({
    queryKey: ['operational-route', epoch, actorId, projectId, selectedId],
    queryFn: ({ signal }) => getOperationalRoute(projectId, selectedId!, signal),
    enabled: !!actorId && !!projectId && !!selectedId,
  })

  useEffect(() => {
    if (requestedId) document.getElementById('operational-routes')?.scrollIntoView({ block: 'start' })
  }, [projectId, requestedId])

  if (!projectId) return null

  return <section id="operational-routes" className="rg-holo-card scroll-mt-20 space-y-3 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-bold text-[var(--rg-text)]">Tuyến nghiệp vụ hiện hành</h2>
      <button type="button" className="rg-btn text-xs" disabled={routes.isFetching || geometry.isFetching || selectedLookup.isFetching} onClick={() => {
        void routes.refetch()
        if (requestedId && !listedItem) void selectedLookup.refetch()
        if (selectedId) void geometry.refetch()
      }}>Tải lại tuyến</button>
    </div>
    {routes.isPending && <p role="status" className="text-sm text-[var(--rg-text-muted)]">Đang tải danh sách tuyến…</p>}
    {routes.isError && <p role="alert" className="text-sm text-[var(--danger)]">Chưa tải được danh sách tuyến hoặc khóa mới nhất.</p>}
    {requestedId && !listedItem && (selectedLookup.isError || selectedLookup.isSuccess && !selectedItem) &&
      <p role="alert" className="text-sm text-[var(--danger)]">Chưa xác nhận được khóa của tuyến đang mở.</p>}
    {visibleItems.length > 0 && <ul className="grid gap-2 lg:grid-cols-2" aria-label="Tuyến và việc giữ tuyến">
      {visibleItems.map(item => {
        const holders = new Map(item.holds.map(hold => [hold.taskId, hold.taskCode]))
        if (item.heldByTaskId) holders.set(item.heldByTaskId, item.heldByTaskCode || holders.get(item.heldByTaskId))
        return <li key={item.routeId} className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--rg-border)] p-2">
          <button type="button" className="rg-btn text-xs" aria-pressed={item.routeId === selectedId} onClick={() => {
            const next = new URLSearchParams(params)
            next.set('routeId', item.routeId)
            setParams(next, { replace: true, preventScrollReset: true })
          }}>{routeLabel(item)}</button>
          {item.locked && <span className="text-xs font-semibold text-[var(--warning)]">Đang bị giữ</span>}
          {[...holders].map(([taskId, code]) => <Link key={taskId} to={operationsSourceLink(basePath, 'CREW_TASK', projectId, taskId)!}
            className="text-xs font-semibold text-[var(--accent-ink)] underline">{code ? `Việc ${code}` : 'Mở việc giữ tuyến'}</Link>)}
        </li>
      })}
    </ul>}
    {routes.hasNextPage && <button type="button" className="rg-btn text-xs" disabled={routes.isFetching} onClick={() => { void routes.fetchNextPage() }}>Tải thêm tuyến</button>}
    {routes.isSuccess && !items.length && !selectedId && <p className="text-sm text-[var(--rg-text-muted)]">Chưa có tuyến nghiệp vụ công bố.</p>}
    {selectedId && geometry.isPending && <p role="status" className="text-sm text-[var(--rg-text-muted)]">Đang đọc hình học tuyến…</p>}
    {geometry.isError && <p role="alert" className="text-sm text-[var(--danger)]">Chưa đọc được hình học tuyến trong dự án này.</p>}
    {geometry.data && <>
      <OperationalRouteMap route={geometry.data} label="Tim tuyến và hai mép theo bề rộng từng đoạn" />
      <ul aria-label="Bề rộng đoạn đường" className="flex flex-wrap gap-2 text-xs">
        {geometry.data.sections.map((section, index) => {
          const detail = selectedItem?.geometryVersion === geometry.data?.geometryVersion
            ? selectedItem.sections.find(item => item.roadSectionVersionId === section.roadSectionVersionId)
            : undefined
          return <li key={section.sectionId} className="rounded-lg bg-[var(--rg-surface-subtle)] px-2 py-1">
            {detail?.name || detail?.code || `Đoạn ${index + 1}`} · {section.widthM.toLocaleString('vi-VN')} m
          </li>
        })}
      </ul>
    </>}
  </section>
}
