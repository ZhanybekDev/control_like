import Supercluster from 'supercluster'
import type { BBox } from 'geojson'
import type { AdminVideoReportView } from '@/entities/video-report'
import { CLUSTER_RADIUS_PX, MAP_MAX_ZOOM, MAP_MIN_ZOOM } from '../model/constants'

interface VisitProps {
  id: string
}

export type VisitMarker =
  | { kind: 'cluster'; clusterId: number; count: number; latitude: number; longitude: number }
  | { kind: 'visit'; item: AdminVideoReportView }

export interface VisitClusters {
  /** Кластеры и одиночные выезды в рамке `[запад, юг, восток, север]` на этом зуме. */
  inView(bbox: BBox, zoom: number): VisitMarker[]
  /** Зум, на котором кластер распадается. Больше `MAP_MAX_ZOOM` — точки совпадают. */
  expansionZoom(clusterId: number): number
  /** Все выезды кластера. */
  leavesOf(clusterId: number): string[]
}

/**
 * Индекс кластеров по выездам дня.
 *
 * `maxZoom` — `MAP_MAX_ZOOM`, а не умолчание supercluster (16): выше своего
 * `maxZoom` он отдаёт сырые точки, и выезды с одинаковыми координатами легли
 * бы друг на друга без кластера. GeoJSON — `[долгота, широта]`, Leaflet —
 * `[широта, долгота]`: перестановка здесь и только здесь.
 */
export function buildVisitClusters(items: readonly AdminVideoReportView[]): VisitClusters {
  const byId = new Map(items.map((item) => [item.id, item]))
  const index = new Supercluster<VisitProps>({
    radius: CLUSTER_RADIUS_PX,
    minZoom: MAP_MIN_ZOOM,
    maxZoom: MAP_MAX_ZOOM,
  })
  index.load(
    items.map((item) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [item.longitude, item.latitude] },
      properties: { id: item.id },
    })),
  )

  return {
    inView: (bbox, zoom) =>
      index.getClusters(bbox, Math.round(zoom)).map((feature): VisitMarker => {
        const props = feature.properties
        if ('cluster' in props && props.cluster) {
          const [longitude, latitude] = feature.geometry.coordinates
          return { kind: 'cluster', clusterId: props.cluster_id, count: props.point_count, latitude, longitude }
        }
        // Точка — сам выезд, с исходными координатами: индекс отдаёт их после
        // перепроецирования, с погрешностью в последних знаках.
        const { id } = props as VisitProps
        const item = byId.get(id)
        if (!item) throw new Error(`visit-clusters: unknown visit ${id}`)
        return { kind: 'visit', item }
      }),
    expansionZoom: (clusterId) => index.getClusterExpansionZoom(clusterId),
    leavesOf: (clusterId) =>
      index.getLeaves(clusterId, Infinity).map((leaf) => leaf.properties.id),
  }
}
