import { apiDelete, apiGet, apiPost } from '@/shared/api'
import type {
  AccountSubmission,
  CreateSubmissionPayload,
  CreateSubmissionResult,
  RequestCodeResult,
  SubmissionStatusResult,
  VerifySubmissionPayload,
} from '../model/types'

export const submissionsApi = {
  list: (signal?: AbortSignal): Promise<AccountSubmission[]> =>
    apiGet<AccountSubmission[]>('/submissions', { signal }),
  // Public: parks the form data and returns a Telegram deep link to confirm.
  create: (payload: CreateSubmissionPayload): Promise<CreateSubmissionResult> =>
    apiPost<CreateSubmissionResult>('/submissions', payload),
  // Public: polls handshake completion by the deep-link token.
  getStatus: (
    token: string,
    signal?: AbortSignal,
  ): Promise<SubmissionStatusResult> =>
    apiGet<SubmissionStatusResult>(
      `/submissions/status/${encodeURIComponent(token)}`,
      { signal },
    ),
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
