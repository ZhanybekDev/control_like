import { retryableImport } from '@/shared/lib'

/**
 * Чанк карты выездов: Leaflet, supercluster и границы областей нужны только
 * на её вкладке. Одно обещание на карту и список областей; провал загрузки
 * (сеть, чанк после выкатки) сбрасывается кнопкой «Повторить».
 */
export const visitsMapModule = retryableImport(() => import('@/widgets/video-visits-map'))

export type VisitsMapModule = Awaited<ReturnType<typeof visitsMapModule.load>>
