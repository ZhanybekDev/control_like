import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { videoReportsApi } from '../api/video-reports-api'
import { isMapTooManyError } from '../lib/format'
import type { AdminVideoReportFilters, VideoVisitMapFilters } from './types'

export const videoReportKeys = {
  all: ['video-reports'] as const,
  me: () => [...videoReportKeys.all, 'me'] as const,
  myDay: () => [...videoReportKeys.me(), 'today'] as const,
  admin: () => [...videoReportKeys.all, 'admin'] as const,
  adminList: (filters: AdminVideoReportFilters) =>
    [...videoReportKeys.admin(), filters] as const,
  // Под `admin()`: закрытие дела и удаление видео из панели карты сбрасывают
  // `admin()` — перечитывается и карта.
  map: (filters: VideoVisitMapFilters) => [...videoReportKeys.admin(), 'map', filters] as const,
  // Ключ мутации отправки: по нему диалог записи знает, что загрузка ещё идёт,
  // и не даёт закрыть себя посреди неё.
  submit: () => [...videoReportKeys.me(), 'submit'] as const,
}

/** Свои видео за сегодня. Какой день «сегодня», решает сервер. */
export function useMyVideoDay() {
  return useQuery({
    queryKey: videoReportKeys.myDay(),
    queryFn: ({ signal }) => videoReportsApi.myDay(signal),
  })
}

/**
 * Список руководства. Прежняя страница остаётся на экране, пока грузится
 * следующая: иначе на каждом листании список схлопывался бы в «Загрузка…».
 */
export function useAdminVideoReports(filters: AdminVideoReportFilters) {
  return useQuery({
    queryKey: videoReportKeys.adminList(filters),
    queryFn: ({ signal }) => videoReportsApi.list(filters, signal),
    placeholderData: keepPreviousData,
  })
}

// Как у общего клиента (`shared/config/query-client.ts`): один повтор сбоя.
const MAP_RETRIES = 1

/**
 * Все выезды дня для карты. Прежний день остаётся на экране, пока грузится
 * новый (`isPlaceholderData`), — страница помечает его как устаревший.
 *
 * Превышение предела (`MAP_TOO_MANY`) не повторяется: ответ будет тем же, а
 * сервер второй раз читал бы 10 001 строку, и текст «сузьте выбор» появлялся
 * бы только после паузы повтора.
 */
export function useVideoVisitMap(filters: VideoVisitMapFilters) {
  return useQuery({
    queryKey: videoReportKeys.map(filters),
    queryFn: ({ signal }) => videoReportsApi.visitMap(filters, signal),
    placeholderData: keepPreviousData,
    retry: (failureCount, error) => !isMapTooManyError(error) && failureCount < MAP_RETRIES,
  })
}
