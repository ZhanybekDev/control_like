import { apiDelete, apiGet, apiPost, apiPut } from '@/shared/api'
import type {
  Mailing,
  MailingRow,
  MailingScheduleRow,
  MailingTemplate,
  SaveMailingPayload,
} from '../model/types'

export const mailingsApi = {
  // Один список: и встроенные рассылки, и свои. Отдельного запроса за своими
  // больше нет — их данные приезжают в поле `custom` строки.
  list: (signal?: AbortSignal): Promise<MailingRow[]> =>
    apiGet<MailingRow[]>('/mailings', { signal }),
  create: (payload: SaveMailingPayload): Promise<Mailing> =>
    apiPost<Mailing>('/mailings/custom', payload),
  update: (id: number, payload: SaveMailingPayload): Promise<Mailing> =>
    apiPut<Mailing>(`/mailings/custom/${id}`, payload),
  remove: (id: number): Promise<void> =>
    apiDelete(`/mailings/custom/${id}`),
  send: (id: number): Promise<Mailing> =>
    apiPost<Mailing>(`/mailings/custom/${id}/send`, {}),
  cancel: (id: number): Promise<Mailing> =>
    apiPost<Mailing>(`/mailings/custom/${id}/cancel`, {}),
}

export const templatesApi = {
  list: (signal?: AbortSignal): Promise<MailingTemplate[]> =>
    apiGet<MailingTemplate[]>('/mailings/templates', { signal }),
  save: (code: string, body: string): Promise<MailingTemplate> =>
    apiPut<MailingTemplate>(`/mailings/templates/${code}`, { body }),
  // Ответ не разбираем: список перечитывается целиком, и подделывать здесь тип
  // ради одной строки значило бы соврать про то, что возвращает apiDelete.
  reset: (code: string): Promise<void> =>
    apiDelete(`/mailings/templates/${code}`),
}

export const schedulesApi = {
  list: (signal?: AbortSignal): Promise<MailingScheduleRow[]> =>
    apiGet<MailingScheduleRow[]>('/mailings/schedules', { signal }),
  save: (mailing: string, sendAt: string): Promise<MailingScheduleRow> =>
    apiPut<MailingScheduleRow>(`/mailings/schedules/${mailing}`, { sendAt }),
  // Ответ не разбираем: список перечитывается целиком, а `apiDelete` отдаёт void.
  reset: (mailing: string): Promise<void> =>
    apiDelete(`/mailings/schedules/${mailing}`),
}
