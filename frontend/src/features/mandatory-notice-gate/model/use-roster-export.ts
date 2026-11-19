import { useTranslation } from 'react-i18next'
import { noticesApi, type RosterEntry } from '@/entities/mandatory-notice'
import { useNameLabels } from '@/entities/config-option'
import { buildRosterDocx, saveBlob } from '../lib/roster-docx'
import {
  buildRosterDocument,
  rosterChangesPayload,
  type RosterDraft,
} from './roster-draft'

/**
 * «Готово» с правками: исправленный список скачивается в Word, а сами правки
 * в JSON уходят ответственному на сервер — файл в WhatsApp могут и не
 * прислать. Ошибка — с текстом для старшего; ответ на сверку отправляет
 * вызывающий, только когда всё дошло.
 */
export function useRosterExport(
  noticeId: number,
  // У обычного уведомления списка нет — хук вызывается всегда, а экспорт нет.
  pssiName: string | null,
  roster: readonly RosterEntry[] | null,
): (draft: RosterDraft) => Promise<void> {
  const { t, i18n } = useTranslation()
  const names = useNameLabels()
  const reason = (cause: unknown): string =>
    cause instanceof Error ? cause.message : String(cause)
  const period = (from: string | null, until: string | null): string =>
    from === null
      ? ''
      : until === null
        ? t('notices.roster.periodFrom', { from })
        : t('notices.roster.periodFromUntil', { from, until })

  return async (draft) => {
    if (pssiName === null || roster === null) {
      throw new Error(`Notice #${noticeId} has no PSSI roster check`)
    }
    const pssiLabel = names.subdivision(pssiName)
    const date = new Date().toLocaleDateString(i18n.language)
    try {
      const content = buildRosterDocument(roster, draft, {
        noName: t('org.noName'),
        position: names.position,
        subdivision: names.subdivision,
        secondedOut: (pssi, from, until) =>
          t('notices.roster.noteOut', { pssi, period: period(from, until) }),
        secondedIn: (pssi, from, until) =>
          t('notices.roster.noteIn', { pssi, period: period(from, until) }),
        joinedNote: t('notices.roster.joinedNote'),
      })
      const blob = await buildRosterDocx(pssiLabel, content, {
        heading: t('notices.roster.docHeading'),
        date,
        number: t('notices.roster.number'),
        fullName: t('notices.roster.fullName'),
        position: t('notices.roster.position'),
        phone: t('notices.roster.phone'),
        note: t('notices.roster.note'),
        left: t('notices.roster.left'),
        joined: t('notices.roster.joined'),
      })
      saveBlob(blob, `${pssiLabel} ${date}.docx`)
    } catch (cause) {
      throw new Error(t('notices.roster.docError', { error: reason(cause) }), { cause })
    }
    try {
      await noticesApi.sendRosterChanges(noticeId, rosterChangesPayload(draft))
    } catch (cause) {
      throw new Error(t('notices.roster.uploadError', { error: reason(cause) }), {
        cause,
      })
    }
  }
}
