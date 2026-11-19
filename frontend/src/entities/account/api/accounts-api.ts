import { apiDelete, apiGet, apiPatch, apiPost, apiUpload } from '@/shared/api'
import type {
  DirectoryEntry,
  Account,
  AccountRole,
  CreateAccountPayload,
  MyProfilePayload,
  UpdateAccountPayload,
} from '../model/types'

export const accountsApi = {
  list: (signal?: AbortSignal): Promise<Account[]> =>
    apiGet<Account[]>('/accounts', { signal }),
  // Справочник для всех авторизованных — без телефона и Telegram.
  directory: (signal?: AbortSignal): Promise<DirectoryEntry[]> =>
    apiGet<DirectoryEntry[]>('/accounts/directory', { signal }),
  // Карточка целиком — телефон, Telegram, кабинет. Только по `accounts.view`.
  get: (id: number, signal?: AbortSignal): Promise<Account> =>
    apiGet<Account>(`/accounts/${id}`, { signal }),
  // The caller's own account (null when their login has no linked account).
  getMe: (signal?: AbortSignal): Promise<Account | null> =>
    apiGet<Account | null>('/accounts/me', { signal }),
  // Self-service edit of the caller's own safe personal fields.
  updateMe: (payload: MyProfilePayload): Promise<Account> =>
    apiPatch<Account>('/accounts/me', payload),
  create: (payload: CreateAccountPayload): Promise<Account> =>
    apiPost<Account>('/accounts', payload),
  update: (id: number, payload: UpdateAccountPayload): Promise<Account> =>
    apiPatch<Account>(`/accounts/${id}`, payload),
  setRole: (id: number, role: AccountRole): Promise<Account> =>
    apiPatch<Account>(`/accounts/${id}/role`, { role }),
  // Своё фото: аккаунт сервер берёт из сессии, идентификатор не передаётся —
  // чужую карточку этим маршрутом не тронуть.
  uploadMyAvatar: (file: File): Promise<void> => {
    const form = new FormData()
    form.append('file', file)
    return apiUpload<void>('/accounts/me/avatar', form)
  },
  removeMyAvatar: (): Promise<void> => apiDelete('/accounts/me/avatar'),
  uploadAvatar: (id: number, file: File): Promise<void> => {
    const form = new FormData()
    form.append('file', file)
    return apiUpload<void>(`/accounts/${id}/avatar`, form)
  },
  removeAvatar: (id: number): Promise<void> =>
    apiDelete(`/accounts/${id}/avatar`),
  remove: (id: number): Promise<void> => apiDelete(`/accounts/${id}`),
  refreshSubscription: (id: number): Promise<Account> =>
    apiPost<Account>(`/accounts/${id}/subscription/refresh`, {}),
}
