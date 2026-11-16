import type { TFunction } from 'i18next'
import { i18next } from '@/shared/i18n'

export type ProposalStatus = 'in_progress' | 'accepted' | 'rejected'

export interface ProposalAuthor {
  id: number
  username: string
  fullName: string | null
}

export interface Proposal {
  id: number
  description: string
  status: ProposalStatus
  createdAt: string
  author: ProposalAuthor
}

const PROPOSAL_STATUS_KEYS: Record<ProposalStatus, string> = {
  in_progress: 'proposals.vRabote',
  accepted: 'proposals.prinyato',
  rejected: 'proposals.otkloneno',
}

/**
 * Подпись статуса на языке сайта. В компоненте передавайте `t` из
 * `useTranslation()` — подпись перерисуется при смене языка.
 */
export function proposalStatusLabel(
  status: ProposalStatus,
  t: TFunction = i18next.t,
): string {
  return t(PROPOSAL_STATUS_KEYS[status])
}

// Подписи статусов для списка на разборе. Геттеры, а не строки: подпись
// берётся на языке сайта в момент чтения, а не застывает при загрузке модуля.
export const PROPOSAL_STATUS_LABELS: Readonly<Record<ProposalStatus, string>> = {
  get in_progress() {
    return proposalStatusLabel('in_progress')
  },
  get accepted() {
    return proposalStatusLabel('accepted')
  },
  get rejected() {
    return proposalStatusLabel('rejected')
  },
}
