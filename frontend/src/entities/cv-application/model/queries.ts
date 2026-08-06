import { useQuery } from '@tanstack/react-query'
import { cvApplicationsApi } from '../api/cv-applications-api'

export const cvApplicationKeys = {
  all: ['cv-applications'] as const,
  detail: (id: number) => ['cv-applications', id] as const,
}

export function useCvApplications() {
  return useQuery({
    queryKey: cvApplicationKeys.all,
    queryFn: ({ signal }) => cvApplicationsApi.list(signal),
  })
}

export function useCvApplication(id: number | null) {
  return useQuery({
    queryKey: cvApplicationKeys.detail(id ?? 0),
    queryFn: ({ signal }) => cvApplicationsApi.detail(id as number, signal),
    enabled: id !== null,
  })
}
