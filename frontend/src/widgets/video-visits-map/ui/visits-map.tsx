import 'leaflet/dist/leaflet.css'
import './visits-map.css'
import { useEffect, useEffectEvent, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import L from 'leaflet'
import type { Feature } from 'geojson'
import { useIntlLocale } from '@/shared/i18n'
import { useNameLabels } from '@/entities/config-option'
import { countByRegion, videoReportTime, type AdminVideoReportView } from '@/entities/video-report'
import { buildVisitClusters } from '../lib/visit-clusters'
import { fillRanges, fillStep } from '../lib/fill-step'
import {
  CLUSTER_ICON_PX,
  FILL_NONE,
  FILL_OPACITY,
  FILL_STEPS,
  FOCUS_ZOOM,
  GEOBOUNDARIES_LICENSE_URL,
  GEOBOUNDARIES_URL,
  KYRGYZSTAN_BOUNDS,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  MAX_BOUNDS_PAD,
  OSM_COPYRIGHT_URL,
  OSM_TILE_URL,
  POINT_COLOR,
  POINT_DELETED_COLOR,
  POINT_RADIUS_PX,
  POINT_RING,
  POINT_SELECTED_RADIUS_PX,
  REGION_BORDER,
  REGION_SELECTED_BORDER,
} from '../model/constants'
import { REGION_SHAPES, type RegionShapeProps } from '../model/regions'

const REGION_BORDER_WEIGHT = 1
const REGION_SELECTED_BORDER_WEIGHT = 3
const POINT_RING_WEIGHT = 2
const ACCURACY_FILL_OPACITY = 0.12
const ACCURACY_BORDER_WEIGHT = 1

export interface VisitsMapProps {
  /** Все выезды дня — по ним окрашиваются области. */
  items: readonly AdminVideoReportView[]
  /** Выбранная область: точки — только её. `null` — вся страна. */
  selectedRegion: string | null
  selectedReportId: string | null
  onSelectRegion: (region: string) => void
  onSelectReport: (id: string) => void
  /** Кластер выездов с одинаковыми координатами: раскрыть его можно только списком. */
  onSelectGroup: (ids: string[]) => void
}

function regionOf(feature: Feature | undefined): string | null {
  const props = feature?.properties as RegionShapeProps | null | undefined
  return props?.region ?? null
}

/** Ссылка атрибуции. Текст — `textContent`: так в разметку не попадёт ничего, кроме самой ссылки. */
function link(href: string, text: string): HTMLAnchorElement {
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.target = '_blank'
  anchor.rel = 'noopener noreferrer'
  anchor.textContent = text
  return anchor
}

/**
 * Карта выездов за день: области, окрашенные по числу выездов, и точки
 * выездов по GPS с кластерами.
 *
 * Leaflet напрямую, без обёртки: карта создаётся в эффекте и уничтожается
 * `map.remove()` в его очистке — двойной эффект StrictMode не даёт «Map
 * container is already initialized». Данные меняют слои, а не пересоздают
 * карту.
 *
 * Подписи Leaflet — только DOM-узлы с `textContent`: `bindTooltip(string)` и
 * `divIcon({ html })` пишут строку в `innerHTML`, а ФИО и названия областей —
 * данные из базы. В значке кластера — только число.
 */
export function VisitsMap({
  items,
  selectedRegion,
  selectedReportId,
  onSelectRegion,
  onSelectReport,
  onSelectGroup,
}: VisitsMapProps) {
  const { t } = useTranslation()
  const locale = useIntlLocale()
  const labels = useNameLabels()

  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const regionsRef = useRef<L.GeoJSON | null>(null)
  const markersRef = useRef<L.LayerGroup | null>(null)
  const lastRegionRef = useRef<string | null>(null)

  const counts = useMemo(() => countByRegion(items), [items])
  const max = useMemo(() => Math.max(0, ...counts.values()), [counts])
  const shown = useMemo(
    () => (selectedRegion === null ? items : items.filter((item) => item.region === selectedRegion)),
    [items, selectedRegion],
  )
  const clusters = useMemo(() => buildVisitClusters(shown), [shown])
  const focus = useMemo(
    () => (selectedReportId === null ? null : (items.find((item) => item.id === selectedReportId) ?? null)),
    [items, selectedReportId],
  )
  // Примитивы, а не сам объект: перечитанный список даёт новый объект того же
  // выезда, и карта не должна заново лететь к нему.
  const focusLatitude = focus?.latitude ?? null
  const focusLongitude = focus?.longitude ?? null
  const focusAccuracyM = focus?.accuracyM ?? null

  const selectRegion = useEffectEvent((region: string) => onSelectRegion(region))
  const selectReport = useEffectEvent((id: string) => onSelectReport(id))
  const selectGroup = useEffectEvent((ids: string[]) => onSelectGroup(ids))

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const map = L.map(container, {
      zoomControl: false,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
      maxBounds: L.latLngBounds(KYRGYZSTAN_BOUNDS).pad(MAX_BOUNDS_PAD),
    })
    map.fitBounds(KYRGYZSTAN_BOUNDS)
    L.tileLayer(OSM_TILE_URL, { maxZoom: MAP_MAX_ZOOM }).addTo(map)

    const regions = L.geoJSON(REGION_SHAPES, {
      onEachFeature: (feature, layer) => {
        const region = regionOf(feature)
        if (region === null) return
        layer.bindTooltip(document.createElement('span'), { sticky: true })
        layer.on('click', () => selectRegion(region))
      },
      style: { className: 'visits-map-region' },
    }).addTo(map)
    const markers = L.layerGroup().addTo(map)

    // Высота контейнера меняется вместе с раскладкой (панель под картой на
    // телефоне, поворот экрана): без пересчёта Leaflet рисует серые полосы.
    const resize = new ResizeObserver(() => map.invalidateSize())
    resize.observe(container)

    mapRef.current = map
    regionsRef.current = regions
    markersRef.current = markers
    return () => {
      resize.disconnect()
      map.remove()
      mapRef.current = null
      regionsRef.current = null
      markersRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const control = L.control
      .zoom({ zoomInTitle: t('visitsMap.zoomIn'), zoomOutTitle: t('visitsMap.zoomOut') })
      .addTo(map)
    return () => {
      control.remove()
    }
  }, [t])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const osm = document.createElement('span')
    osm.append('© ', link(OSM_COPYRIGHT_URL, t('visitsMap.attribution.osm')))
    const boundaries = document.createElement('span')
    boundaries.append(
      `${t('visitsMap.attribution.boundaries')} `,
      link(GEOBOUNDARIES_URL, 'geoBoundaries'),
      `, ${t('visitsMap.attribution.source')} — `,
      link(GEOBOUNDARIES_LICENSE_URL, 'CC BY 3.0 IGO'),
      `, ${t('visitsMap.attribution.simplified')}`,
    )
    // Атрибуцию Leaflet принимает только HTML-строкой; строка собрана из
    // узлов выше, текст в ней экранирован сериализацией.
    const html = `${osm.innerHTML} | ${boundaries.innerHTML}`
    map.attributionControl.addAttribution(html)
    return () => {
      map.attributionControl.removeAttribution(html)
    }
  }, [t])

  useEffect(() => {
    const regions = regionsRef.current
    if (!regions) return
    regions.setStyle((feature) => {
      const region = regionOf(feature)
      const count = region === null ? 0 : (counts.get(region) ?? 0)
      const step = fillStep(count, max)
      const selected = region !== null && region === selectedRegion
      return {
        color: selected ? REGION_SELECTED_BORDER : REGION_BORDER,
        weight: selected ? REGION_SELECTED_BORDER_WEIGHT : REGION_BORDER_WEIGHT,
        fillColor: step === 0 ? FILL_NONE : FILL_STEPS[step - 1],
        fillOpacity: FILL_OPACITY,
      }
    })
    regions.eachLayer((layer) => {
      const region = regionOf((layer as L.Polygon).feature)
      if (region === null) return
      const tip = document.createElement('span')
      tip.textContent = t('visitsMap.regionTooltip', {
        region: labels.region(region),
        count: counts.get(region) ?? 0,
      })
      layer.setTooltipContent(tip)
    })
  }, [counts, max, selectedRegion, labels, t])

  useEffect(() => {
    const map = mapRef.current
    const markers = markersRef.current
    if (!map || !markers) return

    const draw = () => {
      const bounds = map.getBounds()
      markers.clearLayers()
      const inView = clusters.inView(
        [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()],
        map.getZoom(),
      )
      for (const marker of inView) {
        if (marker.kind === 'cluster') {
          const number = document.createElement('span')
          number.textContent = String(marker.count)
          const icon = L.divIcon({
            html: number,
            className: 'visits-map-cluster',
            iconSize: [CLUSTER_ICON_PX, CLUSTER_ICON_PX],
          })
          const cluster = L.marker([marker.latitude, marker.longitude], {
            icon,
            keyboard: true,
            title: t('visitsMap.clusterTitle', { count: marker.count }),
          })
          cluster.on('click', () => {
            const zoom = clusters.expansionZoom(marker.clusterId)
            if (zoom > MAP_MAX_ZOOM) selectGroup(clusters.leavesOf(marker.clusterId))
            else map.flyTo([marker.latitude, marker.longitude], zoom)
          })
          markers.addLayer(cluster)
          continue
        }

        const { item } = marker
        const selected = item.id === selectedReportId
        const point = L.circleMarker([item.latitude, item.longitude], {
          radius: selected ? POINT_SELECTED_RADIUS_PX : POINT_RADIUS_PX,
          color: POINT_RING,
          weight: POINT_RING_WEIGHT,
          fillColor: item.mediaDeletedAt === null ? POINT_COLOR : POINT_DELETED_COLOR,
          fillOpacity: 1,
          className: 'visits-map-point',
        })
        const tip = document.createElement('span')
        // «ФИО, время» — одинаково на обоих языках, перевода не требует.
        tip.textContent = `${item.fullName}, ${videoReportTime(item.startedAt, locale)}`
        point.bindTooltip(tip, { direction: 'top' })
        point.on('click', () => selectReport(item.id))
        markers.addLayer(point)
      }
    }

    draw()
    map.on('moveend', draw)
    return () => {
      map.off('moveend', draw)
    }
  }, [clusters, selectedReportId, locale, t])

  useEffect(() => {
    const map = mapRef.current
    if (!map || focusLatitude === null || focusLongitude === null || focusAccuracyM === null) return
    const center: L.LatLngTuple = [focusLatitude, focusLongitude]
    const accuracy = L.circle(center, {
      radius: focusAccuracyM,
      color: POINT_COLOR,
      weight: ACCURACY_BORDER_WEIGHT,
      fillColor: POINT_COLOR,
      fillOpacity: ACCURACY_FILL_OPACITY,
      interactive: false,
    }).addTo(map)
    map.flyTo(center, Math.max(map.getZoom(), FOCUS_ZOOM))
    return () => {
      accuracy.remove()
    }
  }, [focusLatitude, focusLongitude, focusAccuracyM])

  useEffect(() => {
    const map = mapRef.current
    const regions = regionsRef.current
    if (!map || !regions) return
    const previous = lastRegionRef.current
    lastRegionRef.current = selectedRegion
    if (selectedRegion === null) {
      if (previous !== null) map.flyToBounds(KYRGYZSTAN_BOUNDS)
      return
    }
    const layer = regions
      .getLayers()
      .find((candidate) => regionOf((candidate as L.Polygon).feature) === selectedRegion)
    if (layer) map.flyToBounds((layer as L.Polygon).getBounds())
  }, [selectedRegion])

  // Легенда на телефоне — строкой под картой: в углу узкой карты она
  // закрывала бы восток страны (Иссык-Куль) и его кластеры. С `sm` — поверх
  // карты в правом верхнем углу.
  return (
    <div className="relative isolate">
      <div className="h-[60dvh] min-h-80 overflow-hidden rounded-xl border lg:h-[70dvh]">
        <div
          ref={containerRef}
          role="region"
          aria-label={t('visitsMap.label')}
          className="size-full"
        />
      </div>
      <Legend max={max} />
    </div>
  )
}

function Legend({ max }: { max: number }) {
  const { t } = useTranslation()
  const ranges = fillRanges(max)
  return (
    <div
      className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground sm:pointer-events-none sm:absolute sm:top-2 sm:right-2 sm:z-[1000] sm:mt-0 sm:block sm:rounded-md sm:border sm:bg-background/90 sm:px-2.5 sm:py-2 sm:shadow-sm"
    >
      <p className="font-medium sm:mb-1">{t('visitsMap.legend.title')}</p>
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:block sm:space-y-0.5">
        <li className="flex items-center gap-2">
          <Swatch color={FILL_NONE} />
          {t('visitsMap.legend.none')}
        </li>
        {ranges.map((range) => (
          <li key={range.step} className="flex items-center gap-2 tabular-nums">
            <Swatch color={FILL_STEPS[range.step - 1]} />
            {range.from === range.to ? range.from : `${range.from}–${range.to}`}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Swatch({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="inline-block size-3 shrink-0 rounded-sm border border-foreground/20"
      style={{ backgroundColor: color, opacity: FILL_OPACITY }}
    />
  )
}
