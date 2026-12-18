import { useEffect, useRef, useState } from 'react'
import { LngLatBounds } from 'maplibre-gl'
import { Map, Marker, NavigationControl, getMapLibreStyle } from '../../../utils/maplibre'
import { isWgs84Position, type OperationalRoute } from '../../../api/services/operationalRouteService'
import { getAlignmentNormalAtKm } from './data'
import { interpolateCoordAtKm } from './alignmentGeometryHelpers'
import { calculateHaversineKm } from './alignmentImportHelpers'

interface MapRouteStart {
  routeId: string
  start: [number, number] | null
}

export function operationalRouteFeatures(route: OperationalRoute): GeoJSON.FeatureCollection {
  const centerline = route.centerline
  const features: GeoJSON.Feature[] = [{
    type: 'Feature', properties: { role: 'center' }, geometry: { type: 'LineString', coordinates: centerline },
  }]
  const distanceKm = [0]
  for (let i = 1; i < centerline.length; i++) {
    distanceKm.push(distanceKm[i - 1] + calculateHaversineKm(centerline[i - 1], centerline[i]))
  }
  const lengthKm = distanceKm[distanceKm.length - 1]
  const toKm = route.sections.reduce((max, section) => Math.max(max, section.toM / 1000), 0)
  if (!(lengthKm > 0 && toKm > 0)) return { type: 'FeatureCollection', features }
  // W39 gives chainage for sections and coordinates for vertices. Interpolate by
  // cumulative distance, preserving the official end station for the map overlay.
  const stations = distanceKm.map(distance => distance / lengthKm * toKm)
  const metersPerDegLat = 111320
  const metersPerDegLng = Math.max(1000, metersPerDegLat * Math.cos(centerline[0][1] * Math.PI / 180))
  for (const section of route.sections) {
    const startKm = section.fromM / 1000
    const endKm = section.toM / 1000
    const samples = [...new Set([startKm, ...stations.filter(km => km > startKm && km < endKm), endKm])]
    const halfWidth = section.widthM / 2
    const edge = (side: number) => samples.map(km => {
      const [lng, lat] = interpolateCoordAtKm(km, centerline, stations, true)
      const { normX, normY } = getAlignmentNormalAtKm(km, centerline, stations, metersPerDegLng, metersPerDegLat, true)
      return [lng + side * normX * halfWidth / metersPerDegLng, lat + side * normY * halfWidth / metersPerDegLat]
    })
    const left = edge(1)
    const right = edge(-1)
    features.push({
      type: 'Feature',
      properties: { role: 'edge', sectionId: section.sectionId, widthM: section.widthM },
      geometry: { type: 'MultiLineString', coordinates: [left, right] },
    }, {
      type: 'Feature',
      properties: { role: 'surface' },
      geometry: { type: 'Polygon', coordinates: [[...left, ...right.slice().reverse(), left[0]]] },
    })
  }
  return { type: 'FeatureCollection', features }
}

const noStarts: MapRouteStart[] = []

export function OperationalRouteMap({ route, starts = noStarts, label, onSelect }: {
  route?: OperationalRoute
  starts?: MapRouteStart[]
  label: string
  onSelect?: (routeId: string) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const [mapUnavailable, setMapUnavailable] = useState(false)

  useEffect(() => {
    const validStarts = starts.filter(marker => isWgs84Position(marker.start))
    const coordinates = [...(route?.centerline ?? []), ...validStarts.flatMap(marker => marker.start ? [marker.start] : [])]
    if (!container.current || coordinates.length === 0) return
    let map: Map
    try {
      map = new Map({
        container: container.current, style: getMapLibreStyle('STREETS'), center: coordinates[0], zoom: 15, scrollZoom: false,
      })
      setMapUnavailable(false)
    } catch {
      setMapUnavailable(true)
      return
    }
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    const markers = validStarts.map(({ routeId, start }) => {
      if (!start) return undefined
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-[var(--accent-ink)] text-white shadow cursor-pointer'
      button.textContent = '•'
      button.setAttribute('aria-label', 'Mở tuyến từ điểm đầu')
      button.setAttribute('aria-pressed', String(route?.routeId === routeId))
      button.onclick = () => onSelect?.(routeId)
      return new Marker({ element: button }).setLngLat(start).addTo(map)
    })
    map.on('style.load', () => {
      if (route) {
        map.addSource('operational-route', { type: 'geojson', data: operationalRouteFeatures(route), tolerance: 0 })
        map.addLayer({ id: 'road-surface', type: 'fill', source: 'operational-route', filter: ['==', ['get', 'role'], 'surface'], paint: { 'fill-color': '#c95b18', 'fill-opacity': 0.25 } })
        map.addLayer({ id: 'road-edges', type: 'line', source: 'operational-route', filter: ['==', ['get', 'role'], 'edge'], paint: { 'line-color': '#c95b18', 'line-width': 2 } })
        map.addLayer({ id: 'road-center', type: 'line', source: 'operational-route', filter: ['==', ['get', 'role'], 'center'], paint: { 'line-color': '#78320e', 'line-width': 2 } })
      }
    })
    if (coordinates.length > 1) {
      const bounds = new LngLatBounds()
      coordinates.forEach(coordinate => bounds.extend(coordinate))
      map.fitBounds(bounds, { padding: 40, maxZoom: 18, duration: 0 })
    }
    return () => {
      markers.forEach(marker => marker?.remove())
      map.remove()
    }
  }, [route, starts, onSelect])

  return <div>
    <div ref={container} aria-label={label} className={mapUnavailable ? 'sr-only' : 'h-72 w-full rounded-lg border border-[var(--rg-border)]'} />
    {mapUnavailable && <p role="status" className="text-sm text-[var(--rg-text-muted)]">Thiết bị chưa mở được bản đồ tuyến.</p>}
  </div>
}
