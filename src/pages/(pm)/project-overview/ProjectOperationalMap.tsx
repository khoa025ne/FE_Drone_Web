import { useCallback, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { OperationsProject } from '../../../api/services/operationsDashboardService'
import { getOperationalRoute, isWgs84Position } from '../../../api/services/operationalRouteService'
import { OperationalRouteMap } from '../alignment/OperationalRouteMap'

const noRoutes: NonNullable<OperationsProject['mapRoutes']> = []
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function ProjectOperationalMap({ projectId, mapRoutes, basePath, epoch, actorId }: {
  projectId: string
  mapRoutes: OperationsProject['mapRoutes']
  basePath: string
  epoch: number
  actorId?: string
}) {
  const routes = useMemo(() => Array.isArray(mapRoutes) ? mapRoutes.filter(route => route && uuid.test(route.routeId)) : noRoutes, [mapRoutes])
  const [selected, setSelected] = useState('')
  const onSelect = useCallback((routeId: string) => setSelected(routeId), [])
  const routeId = routes.find(route => route?.routeId === selected)?.routeId ??
    routes.find(route => route && uuid.test(route.routeId))?.routeId
  const geometry = useQuery({
    queryKey: ['operational-route', epoch, actorId, projectId, routeId],
    enabled: !!actorId && !!routeId,
    queryFn: ({ signal }) => getOperationalRoute(projectId, routeId!, signal),
  })
  const alignmentPath = `${basePath}/projects/${encodeURIComponent(projectId)}/alignment`

  return <section className="rg-holo-card space-y-3 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-bold text-[var(--rg-text)]">Bản đồ tuyến hiện hành</h2>
      <Link className="rg-btn text-sm" to={routeId ? `${alignmentPath}?routeId=${encodeURIComponent(routeId)}#operational-routes` : alignmentPath}>
        Mở quản lý tuyến
      </Link>
    </div>
    {routes.some(route => route && isWgs84Position(route.start)) || geometry.data
      ? <OperationalRouteMap route={geometry.data} starts={routes} onSelect={onSelect} label="Điểm đầu và tim tuyến hiện hành" />
      : !routeId && <p className="text-sm text-[var(--rg-text-muted)]">Chưa có tuyến nghiệp vụ công bố.</p>}
    {routeId && routes.length > 1 && <div className="flex flex-wrap gap-2" aria-label="Chọn tuyến trên bản đồ">
      {routes.map((route, index) => route && uuid.test(route.routeId) && <button type="button" className="rg-btn text-xs" key={route.routeId}
        aria-pressed={route.routeId === routeId} onClick={() => onSelect(route.routeId)}>Tuyến {index + 1}</button>)}
    </div>}
    {routeId && geometry.isPending && <p role="status" className="text-sm text-[var(--rg-text-muted)]">Đang đọc hình học tuyến…</p>}
    {geometry.isError && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-[var(--danger)]">
      Chưa đọc được hình học tuyến.
      <button type="button" className="rg-btn" onClick={() => { void geometry.refetch() }}>Thử lại</button>
    </div>}
  </section>
}
