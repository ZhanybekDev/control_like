import { apiDelete, apiGet, apiPatch, apiUpload } from '@/shared/api'
import type {
  CreateCvApplicationPayload,
  CvApplication,
  CvApplicationSummary,
  CvStatus,
} from '../model/types'

export const cvApplicationsApi = {
  // Public — a candidate has no account. The answers go as a JSON string part
  // alongside the photo file part, because multipart carries no types.
  submit: (
    payload: CreateCvApplicationPayload,
    photo: File,
  ): Promise<CvApplicationSummary> => {
    const form = new FormData()
    form.append('payload', JSON.stringify(payload))
    form.append('photo', photo)
    return apiUpload<CvApplicationSummary>('/cv-applications', form)
  },
  list: (signal?: AbortSignal): Promise<CvApplicationSummary[]> =>
    apiGet<CvApplicationSummary[]>('/cv-applications', { signal }),
  detail: (id: number, signal?: AbortSignal): Promise<CvApplication> =>
    apiGet<CvApplication>(`/cv-applications/${id}`, { signal }),
  updateStatus: (id: number, status: CvStatus): Promise<CvApplicationSummary> =>
    apiPatch<CvApplicationSummary>(`/cv-applications/${id}/status`, { status }),
  remove: (id: number): Promise<void> => apiDelete(`/cv-applications/${id}`),
}
