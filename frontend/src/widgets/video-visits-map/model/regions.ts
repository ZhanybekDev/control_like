import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import shapes from './kyrgyzstan-regions.geo.json'

export interface RegionShapeProps {
  /** Название области — ровно `subdivision_region.name` справочника. */
  region: string
}

export type RegionShapes = FeatureCollection<Polygon | MultiPolygon, RegionShapeProps>

/**
 * Границы областей Кыргызстана.
 *
 * Источник: geoBoundaries, набор gbHumanitarian KGZ ADM1 (данные МЧС КР через
 * HDX, 2018), файл `releaseData/gbHumanitarian/KGZ/ADM1/
 * geoBoundaries-KGZ-ADM1_simplified.geojson` репозитория wmgeolab/geoBoundaries,
 * коммит 9469f09. Лицензия CC BY 3.0 IGO — атрибуция со ссылкой на лицензию
 * показывается на карте.
 *
 * Что изменено: упрощено и сопоставлено со справочником одной командой
 * (mapshaper 0.8.5 — только инструмент, в зависимости не входит):
 *
 *   npx mapshaper@0.8.5 geoBoundaries-KGZ-ADM1_simplified.geojson \
 *     -each 'region=({…таблица ниже…})[shapeName]' -dissolve region \
 *     -simplify 15% keep-shapes -filter-fields region \
 *     -o precision=0.0001 format=geojson kyrgyzstan-regions.geo.json
 *
 * Таблица `shapeName` → `region`:
 *   Batken → Баткенская область; Bishkek (city) → Бишкек;
 *   Chui → Чуйская область; Issyk-Kul → Иссык-Кульская область;
 *   Jalal-Abad → Джалал-Абадская область; Naryn → Нарынская область;
 *   Osh → Ошская область; Osh (city) → Ошская область (в справочнике города
 *   Ош нет — слит с областью); Talas → Таласская область.
 *
 * Имя, которого нет в таблице, дало бы полигон без `region` — его ловит
 * `regions.test.ts`.
 */
export const REGION_SHAPES: RegionShapes = shapes as RegionShapes

/** Области, у которых на карте есть границы. */
export const MAPPED_REGIONS: ReadonlySet<string> = new Set(
  REGION_SHAPES.features.map((feature) => feature.properties.region),
)
