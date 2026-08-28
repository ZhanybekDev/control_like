import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { mailingsApi, schedulesApi, templatesApi } from '../api/mailings-api'
import { mailingKeys } from './queries'
import type {
  Mailing,
  MailingScheduleRow,
  MailingTemplate,
  SaveMailingPayload,
} from './types'

// Любое действие меняет и саму рассылку, и её счётчики отправки — список
// перечитывается целиком, отдельного кэша на строку нет.
const refresh = (qc: QueryClient): void => {
  void qc.invalidateQueries({ queryKey: mailingKeys.all })
}

export function useCreateMailing() {
  const qc = useQueryClient()
  return useMutation<Mailing, Error, SaveMailingPayload>({
    mutationFn: (payload) => mailingsApi.create(payload),
    onSuccess: () => refresh(qc),
  })
}

export function useUpdateMailing() {
  const qc = useQueryClient()
  return useMutation<Mailing, Error, { id: number; payload: SaveMailingPayload }>({
    mutationFn: ({ id, payload }) => mailingsApi.update(id, payload),
    onSuccess: () => refresh(qc),
  })
}

export function useDeleteMailing() {
  const qc = useQueryClient()
  return useMutation<void, Error, number>({
    mutationFn: (id) => mailingsApi.remove(id),
    onSuccess: () => refresh(qc),
  })
}

export function useSendMailing() {
  const qc = useQueryClient()
  return useMutation<Mailing, Error, number>({
    mutationFn: (id) => mailingsApi.send(id),
    onSuccess: () => refresh(qc),
  })
}

export function useCancelMailing() {
  const qc = useQueryClient()
  return useMutation<Mailing, Error, number>({
    mutationFn: (id) => mailingsApi.cancel(id),
    onSuccess: () => refresh(qc),
  })
}

const refreshTemplates = (qc: QueryClient): void => {
  void qc.invalidateQueries({ queryKey: mailingKeys.templates() })
}

export function useSaveTemplate() {
  const qc = useQueryClient()
  return useMutation<MailingTemplate, Error, { code: string; body: string }>({
    mutationFn: ({ code, body }) => templatesApi.save(code, body),
    onSuccess: () => refreshTemplates(qc),
  })
}

export function useResetTemplate() {
  const qc = useQueryClient()
  return useMutation<void, Error, string>({
    mutationFn: (code) => templatesApi.reset(code),
    onSuccess: () => refreshTemplates(qc),
  })
}

const refreshSchedules = (qc: QueryClient): void => {
  void qc.invalidateQueries({ queryKey: mailingKeys.schedules() })
}

export function useSaveSchedule() {
  const qc = useQueryClient()
  return useMutation<MailingScheduleRow, Error, { mailing: string; sendAt: string }>({
    mutationFn: ({ mailing, sendAt }) => schedulesApi.save(mailing, sendAt),
    onSuccess: () => refreshSchedules(qc),
  })
}

export function useResetSchedule() {
  const qc = useQueryClient()
  return useMutation<void, Error, string>({
    mutationFn: (mailing) => schedulesApi.reset(mailing),
    onSuccess: () => refreshSchedules(qc),
  })
}
