import { useQuery } from '@tanstack/react-query'
import { mailingsApi, schedulesApi, templatesApi } from '../api/mailings-api'

export const mailingKeys = {
  all: ['mailings'] as const,
  templates: () => ['mailings', 'templates'] as const,
  schedules: () => ['mailings', 'schedules'] as const,
}

export function useMailings() {
  return useQuery({
    queryKey: mailingKeys.all,
    queryFn: ({ signal }) => mailingsApi.list(signal),
  })
}

export function useMailingTemplates() {
  return useQuery({
    queryKey: mailingKeys.templates(),
    queryFn: ({ signal }) => templatesApi.list(signal),
  })
}

export function useMailingSchedules() {
  return useQuery({
    queryKey: mailingKeys.schedules(),
    queryFn: ({ signal }) => schedulesApi.list(signal),
  })
}
