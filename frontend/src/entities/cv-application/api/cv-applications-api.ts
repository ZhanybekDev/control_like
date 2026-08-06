import { apiDelete, apiGet, apiPatch, apiUpload } from '@/shared/api'
import type { CvDocumentKind } from '../model/questionnaire'
import type {
  CreateCvApplicationPayload,
  CvApplication,
  CvApplicationSummary,
  CvStatus,
} from '../model/types'

// Whichever attachments the candidate provided, keyed by slot. Every one is
// optional, so an absent key means "not attached", not "empty file".
export type CvDocumentFiles = Partial<Record<CvDocumentKind, File>>

export const cvApplicationsApi = {
  // Public — a candidate has no account. The answers go as a JSON string part
  // alongside the file parts, because multipart carries no types.
  submit: (
    payload: CreateCvApplicationPayload,
    photo: File,
    documents: CvDocumentFiles,
  ): Promise<CvApplicationSummary> => {
    const form = new FormData()
    form.append('payload', JSON.stringify(payload))
    form.append('photo', photo)
    for (const [kind, file] of Object.entries(documents)) {
      if (file) form.append(kind, file)
    }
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
