import { describe, expect, it } from 'vitest'
import { MAPPED_REGIONS, REGION_SHAPES } from './regions'

// Зеркало `KYRGYZSTAN_REGIONS` из
// `backend/src/config-options/entities/subdivision-region.entity.ts` плюс
// «Бишкек» из справочника стенда: фронтенд бэкенд не импортирует.
const REGIONS = [
  'Баткенская область',
  'Бишкек',
  'Джалал-Абадская область',
  'Иссык-Кульская область',
  'Нарынская область',
  'Ошская область',
  'Таласская область',
  'Чуйская область',
]

// Статический файл в чанке карты: держим его лёгким.
const MAX_FILE_BYTES = 100 * 1024

describe('REGION_SHAPES', () => {
  it('should_have_exactly_one_shape_for_every_region_and_no_others', () => {
    const names = REGION_SHAPES.features.map((feature) => feature.properties.region)

    expect([...names].sort()).toEqual([...REGIONS].sort())
    expect([...MAPPED_REGIONS].sort()).toEqual([...REGIONS].sort())
  })

  it('should_hold_only_polygons', () => {
    for (const feature of REGION_SHAPES.features) {
      expect(['Polygon', 'MultiPolygon']).toContain(feature.geometry.type)
    }
  })

  it('should_stay_small', () => {
    expect(new TextEncoder().encode(JSON.stringify(REGION_SHAPES)).length).toBeLessThan(MAX_FILE_BYTES)
  })
})
