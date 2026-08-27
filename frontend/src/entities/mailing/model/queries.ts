import { useQuery } from '@tanstack/react-query'
import { mailingsApi, templatesApi } from '../api/mailings-api'

export const mailingKeys = {
  all: ['mailings'] as const,
  templates: () => ['mailings', 'templates'] as const,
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
