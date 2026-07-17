import { apiDelete, apiGet, apiPost } from '@/shared/api'
import type {
  AccountSubmission,
  CreateSubmissionPayload,
  RequestCodeResult,
  VerifySubmissionPayload,
} from '../model/types'

export const submissionsApi = {
  list: (signal?: AbortSignal): Promise<AccountSubmission[]> =>
    apiGet<AccountSubmission[]>('/submissions', { signal }),
  // Public, no-verification path: submit straight to moderation.
  create: (payload: CreateSubmissionPayload): Promise<{ status: string }> =>
    apiPost<{ status: string }>('/submissions', payload),
  // Public step 1: issues the code the applicant places in their Instagram bio.
  requestCode: (payload: CreateSubmissionPayload): Promise<RequestCodeResult> =>
    apiPost<RequestCodeResult>('/submissions/request-code', payload),
  // Public step 2: server reads the bio and confirms the code is present.
  verify: (payload: VerifySubmissionPayload): Promise<{ status: string }> =>
    apiPost<{ status: string }>('/submissions/verify', payload),
  approve: (id: number): Promise<unknown> =>
    apiPost<unknown>(`/submissions/${id}/approve`, {}),
  reject: (id: number): Promise<AccountSubmission> =>
    apiPost<AccountSubmission>(`/submissions/${id}/reject`, {}),
  remove: (id: number): Promise<void> => apiDelete(`/submissions/${id}`),
}
