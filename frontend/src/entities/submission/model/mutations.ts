import { useMutation, useQueryClient } from '@tanstack/react-query'
import { submissionsApi } from '../api/submissions-api'
import { submissionKeys } from './queries'
import type {
  AccountSubmission,
  CreateSubmissionPayload,
  CreateSubmissionResult,
  RequestCodeResult,
  VerifySubmissionPayload,
} from './types'

// Public entry point — parks the form data and returns a Telegram deep link the
// applicant opens to confirm.
export function useCreateSubmission() {
  return useMutation<CreateSubmissionResult, Error, CreateSubmissionPayload>({
    mutationFn: (payload) => submissionsApi.create(payload),
  })
}

// Public, step 1 — issues the bio code. Nothing to invalidate (the anonymous
// user can't see the queue); the form drives the UI with the returned code.
export function useRequestCode() {
  return useMutation<RequestCodeResult, Error, CreateSubmissionPayload>({
    mutationFn: (payload) => submissionsApi.requestCode(payload),
  })
}

// Public, step 2 — asks the server to re-read the bio and confirm the code.
export function useVerifyCode() {
  return useMutation<{ status: string }, Error, VerifySubmissionPayload>({
    mutationFn: (payload) => submissionsApi.verify(payload),
  })
}

export function useApproveSubmission() {
  const qc = useQueryClient()
  return useMutation<unknown, Error, number>({
    mutationFn: (id) => submissionsApi.approve(id),
    // Approving creates an account too; the admin page additionally refreshes
    // the accounts list (it owns the cross-entity key).
    onSuccess: () => qc.invalidateQueries({ queryKey: submissionKeys.all }),
  })
}

export function useRejectSubmission() {
  const qc = useQueryClient()
  return useMutation<AccountSubmission, Error, number>({
    mutationFn: (id) => submissionsApi.reject(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: submissionKeys.all }),
  })
}

export function useDeleteSubmission() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => submissionsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: submissionKeys.all }),
  })
}
