import type { LatLngBoundsLiteral } from 'leaflet'

/**
 * Тайлы OpenStreetMap. Политика OSM: только этот адрес, видимая атрибуция,
 * браузер шлёт Referer (страница его не запрещает), никаких ботов — e2e и
 * любые автоматические проверки отдают тайлы-заглушки, а не ходят сюда.
 */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright'

/** Источник границ областей и его лицензия (CC BY требует ссылку на неё). */
export const GEOBOUNDARIES_URL = 'https://www.geoboundaries.org/'
export const GEOBOUNDARIES_LICENSE_URL = 'https://creativecommons.org/licenses/by/3.0/igo/'

/** Кыргызстан целиком с полями: по ним открывается карта и ограничен её сдвиг. */
export const KYRGYZSTAN_BOUNDS: LatLngBoundsLiteral = [
  [39.1, 69.2],
  [43.35, 80.3],
]
/** Сколько можно утащить карту за границы страны, долей её размера. */
export const MAX_BOUNDS_PAD = 0.3

/** Страна шириной ≈ 900 км на 6-м зуме — ≈ 495 px и в телефон 375 px не влезает. */
export const MAP_MIN_ZOOM = 5
export const MAP_MAX_ZOOM = 18
/** Выбранный выезд приближается хотя бы до уровня улиц. */
export const FOCUS_ZOOM = 16

/** Радиус кластера, px: точки ближе сливаются в кружок с числом. */
export const CLUSTER_RADIUS_PX = 48
/** Кружок кластера — меньше радиуса, чтобы соседние кружки не налезали. */
export const CLUSTER_ICON_PX = 36

/**
 * Заливка областей по числу выездов: одна синяя шкала от светлого к тёмному,
 * 5 ступеней, и нейтральный цвет для области без выездов. Шкала проверена
 * валидатором палитры (монотонная светлота, различимые соседние ступени,
 * светлая ступень видна на светлом фоне). Цвета — литералы, а не токены темы:
 * Leaflet пишет их в атрибуты SVG, а подложка OSM светлая в обеих темах.
 */
export const FILL_STEPS = ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#0d366b'] as const
export const FILL_NONE = '#f0efec'
export const FILL_OPACITY = 0.55
export const REGION_BORDER = '#52514e'
export const REGION_SELECTED_BORDER = '#0b0b0b'

/** Точка выезда; видео удалено — серая (строка выезда осталась). */
export const POINT_COLOR = '#eb6834'
export const POINT_DELETED_COLOR = '#8a8984'
export const POINT_RING = '#ffffff'
export const POINT_RADIUS_PX = 7
export const POINT_SELECTED_RADIUS_PX = 10
