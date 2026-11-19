import { describe, expect, it } from 'vitest'
import type { AdminVideoReportView } from '@/entities/video-report'
import { MAP_MAX_ZOOM } from '../model/constants'
import { buildVisitClusters } from './visit-clusters'

const visit = (id: string, latitude: number, longitude: number): AdminVideoReportView => ({
  id,
  workDate: '2026-11-18',
  startedAt: '2026-11-18T05:00:00.000Z',
  caseId: 1,
  caseNumber: 'А-1',
  caseClosedAt: null,
  region: 'Бишкек',
  locality: 'Бишкек',
  street: 'Чуй 1',
  latitude,
  longitude,
  accuracyM: 10,
  durationMs: 10_000,
  sizeBytes: 1,
  mediaDeletedAt: null,
  accountId: 1,
  fullName: 'Асанов Асан',
  pssiName: 'ПССИ',
})

const WORLD: [number, number, number, number] = [-180, -85, 180, 85]

// Две точки в Бишкеке в ~300 м друг от друга и одна в Оше.
const BISHKEK_A = visit('a', 42.8746, 74.5698)
const BISHKEK_B = visit('b', 42.8771, 74.5721)
const OSH = visit('osh', 40.5283, 72.7985)

describe('buildVisitClusters', () => {
  it('should_merge_nearby_points_when_zoomed_out_and_split_them_when_zoomed_in', () => {
    const clusters = buildVisitClusters([BISHKEK_A, BISHKEK_B, OSH])

    const far = clusters.inView(WORLD, 6)
    expect(far).toHaveLength(2)
    expect(far).toContainEqual(expect.objectContaining({ kind: 'cluster', count: 2 }))
    expect(far).toContainEqual({ kind: 'visit', item: OSH })

    const near = clusters.inView(WORLD, MAP_MAX_ZOOM)
    expect(near.map((marker) => (marker.kind === 'visit' ? marker.item.id : null)).sort()).toEqual([
      'a',
      'b',
      'osh',
    ])
  })

  it('should_zoom_into_a_cluster_of_distinct_points', () => {
    const clusters = buildVisitClusters([BISHKEK_A, BISHKEK_B])
    const [cluster] = clusters.inView(WORLD, 6)
    if (cluster.kind !== 'cluster') throw new Error('ожидался кластер')

    expect(clusters.expansionZoom(cluster.clusterId)).toBeLessThanOrEqual(MAP_MAX_ZOOM)
  })

  // Два выезда с одними координатами не расходятся ни на каком зуме: кластер
  // остаётся и на максимальном, а раскрыть его можно только списком.
  it('should_keep_identical_points_clustered_at_the_max_zoom', () => {
    const clusters = buildVisitClusters([visit('x', 42.87, 74.59), visit('y', 42.87, 74.59)])

    const atMax = clusters.inView(WORLD, MAP_MAX_ZOOM)
    expect(atMax).toHaveLength(1)
    const [cluster] = atMax
    if (cluster.kind !== 'cluster') throw new Error('ожидался кластер')
    expect(clusters.expansionZoom(cluster.clusterId)).toBeGreaterThan(MAP_MAX_ZOOM)
    expect(clusters.leavesOf(cluster.clusterId).sort()).toEqual(['x', 'y'])
  })

  // Рамка — [запад, юг, восток, север] в градусах долготы и широты: перепутай
  // их местами, и Бишкек «уехал» бы в Индийский океан.
  it('should_find_a_point_by_its_latitude_and_longitude', () => {
    const clusters = buildVisitClusters([BISHKEK_A, OSH])
    const aroundBishkek: [number, number, number, number] = [74.4, 42.8, 74.7, 42.95]

    expect(clusters.inView(aroundBishkek, MAP_MAX_ZOOM)).toEqual([{ kind: 'visit', item: BISHKEK_A }])
  })
})
