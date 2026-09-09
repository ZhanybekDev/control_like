import { apiDelete, apiPatch } from '@/shared/api'
import type { ReportRow } from './activity-api'

export interface ReportEditPayload {
  /**
   * Текст без разметки. Дня здесь нет: правка исправляет написанное, а не
   * переносит его в другое число — это была бы уже другая операция.
   *
   * Администратор правит именно текст: форматирование — дело автора, и
   * предлагать руководителю редактировать документ редактора значило бы
   * показать ему JSON.
   */
  report: string
}

export function editReport(
  reportId: number,
  payload: ReportEditPayload,
): Promise<ReportRow> {
  return apiPatch<ReportRow>(`/kpd/activity/report/${reportId}`, payload)
}

export function deleteReport(reportId: number): Promise<void> {
  return apiDelete(`/kpd/activity/report/${reportId}`)
}
