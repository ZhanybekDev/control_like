import { useQuery } from '@tanstack/react-query'
import { mailingsApi } from '../api/mailings-api'

// Ключ один на весь список: рассылка — одна сущность, и всё, что её меняет,
// сбрасывает этот ключ.
export const mailingKeys = {
  all: ['mailings'] as const,
}

export function useMailingList() {
  return useQuery({
    queryKey: mailingKeys.all,
    queryFn: ({ signal }) => mailingsApi.list(signal),
  })
}
