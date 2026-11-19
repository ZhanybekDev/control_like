import { apiDelete, apiGet, apiPatch, apiPost, apiUpload, apiUrl } from '@/shared/api'
import type {
  AdminVideoReportFilters,
  AdminVideoReportPage,
  MyVideoDay,
  RecordingSession,
  SubmitVideoReportInput,
  VideoCaseState,
  VideoReportFilterFields,
  VideoReportMediaKind,
  VideoReportView,
  VideoVisitMap,
  VideoVisitMapFilters,
} from '../model/types'

// Имя файла — только подсказка multer'у; что внутри, решает проба ffmpeg на
// сервере. Расширение по контейнеру записи, чтобы файл в логах читался.
function recordingFileName(video: Blob): string {
  return video.type.startsWith('video/mp4') ? 'recording.mp4' : 'recording.webm'
}

function filterParams(filters: VideoReportFilterFields): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.day) params.set('day', filters.day)
  if (filters.pssi) params.set('pssi', filters.pssi)
  if (filters.caseNumber) params.set('case', filters.caseNumber)
  return params
}

function adminListQuery(filters: AdminVideoReportFilters): string {
  const params = filterParams(filters)
  params.set('limit', String(filters.limit))
  params.set('offset', String(filters.offset))
  return params.toString()
}

// Свои видео — маршруты `/video-reports/me/**`: идентификатора сотрудника они
// не принимают, аккаунт сервер берёт из куки сессии.
export const videoReportsApi = {
  myDay: (signal?: AbortSignal): Promise<MyVideoDay> =>
    apiGet<MyVideoDay>('/video-reports/me', { signal }),

  startSession: (caseNumber: string): Promise<RecordingSession> =>
    apiPost<RecordingSession>('/video-reports/me/sessions', { caseNumber }),

  // Номера дела в форме нет намеренно: дело сервер берёт из подписанной
  // сессии, и лишнее поле он отвергает (400).
  submit: ({ token, video, address, coordinates }: SubmitVideoReportInput): Promise<VideoReportView> => {
    const form = new FormData()
    form.append('file', video, recordingFileName(video))
    form.append('region', address.region)
    form.append('locality', address.locality)
    form.append('street', address.street)
    form.append('latitude', String(coordinates.latitude))
    form.append('longitude', String(coordinates.longitude))
    form.append('accuracyM', String(coordinates.accuracyM))
    return apiUpload<VideoReportView>(
      `/video-reports/me/sessions/${encodeURIComponent(token)}/video`,
      form,
    )
  },

  myMediaUrl: (id: string, media: VideoReportMediaKind): string =>
    apiUrl(`/video-reports/me/${id}/${media}`),

  list: (filters: AdminVideoReportFilters, signal?: AbortSignal): Promise<AdminVideoReportPage> =>
    apiGet<AdminVideoReportPage>(`/video-reports?${adminListQuery(filters)}`, { signal }),

  // Карта — всегда один день и без `limit`/`offset`: сервер с
  // `forbidNonWhitelisted` отверг бы их 400.
  visitMap: (filters: VideoVisitMapFilters, signal?: AbortSignal): Promise<VideoVisitMap> =>
    apiGet<VideoVisitMap>(`/video-reports/map?${filterParams(filters).toString()}`, { signal }),

  mediaUrl: (id: string, media: VideoReportMediaKind): string =>
    apiUrl(`/video-reports/${id}/${media}`),

  setCaseClosed: (caseId: number, closed: boolean): Promise<VideoCaseState> =>
    apiPatch<VideoCaseState>(`/video-cases/${caseId}`, { closed }),

  deleteMedia: (id: string): Promise<void> => apiDelete(`/video-reports/${id}/media`),
}
