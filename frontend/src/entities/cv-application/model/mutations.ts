import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  cvApplicationsApi,
  type CvDocumentFiles,
} from '../api/cv-applications-api'
import { cvApplicationKeys } from './queries'
import type {
  CreateCvApplicationPayload,
  CvApplicationSummary,
  CvStatus,
} from './types'

// Used by the public form only — no cache to invalidate, the submitter is not
// logged in and never sees the list.
export function useSubmitCvApplication() {
  return useMutation<
    CvApplicationSummary,
    Error,
    {
      payload: CreateCvApplicationPayload
      photo: File
      documents: CvDocumentFiles
    }
  >({
    mutationFn: ({ payload, photo, documents }) =>
      cvApplicationsApi.submit(payload, photo, documents),
  })
}

export function useUpdateCvStatus() {
  const qc = useQueryClient()
  return useMutation<
    CvApplicationSummary,
    Error,
    { id: number; status: CvStatus }
  >({
    mutationFn: ({ id, status }) => cvApplicationsApi.updateStatus(id, status),
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: cvApplicationKeys.all })
      void qc.invalidateQueries({ queryKey: cvApplicationKeys.detail(id) })
    },
  })
}

export function useDeleteCvApplication() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => cvApplicationsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: cvApplicationKeys.all }),
  })
}
