import { useQuery } from '@tanstack/react-query'
import { accountsApi } from '../api/accounts-api'
import type { Account, DirectoryEntry } from './types'

export const accountKeys = {
  all: ['accounts'] as const,
  list: () => [...accountKeys.all, 'list'] as const,
  me: () => [...accountKeys.all, 'me'] as const,
}

// Полный список: ПИН, телефон, Telegram. Сервер отдаёт его только по праву
// `accounts.view`, поэтому звать его можно лишь со страниц под этим правом.
export function useAccounts() {
  return useQuery<Account[]>({
    queryKey: accountKeys.list(),
    queryFn: ({ signal }) => accountsApi.list(signal),
  })
}

// Справочник коллег для всех авторизованных — имя, фото, день рождения,
// Instagram. Всё, что нужно ленте дней рождения и календарю.
export function useDirectory() {
  return useQuery<DirectoryEntry[]>({
    queryKey: [...accountKeys.list(), 'directory'],
    queryFn: ({ signal }) => accountsApi.directory(signal),
  })
}

// The caller's own account for the about-me page. `null` = no linked account
// (e.g. a bare admin login) — a real state the page renders, not an error.
export function useMyAccount() {
  return useQuery<Account | null>({
    queryKey: accountKeys.me(),
    queryFn: ({ signal }) => accountsApi.getMe(signal),
  })
}
