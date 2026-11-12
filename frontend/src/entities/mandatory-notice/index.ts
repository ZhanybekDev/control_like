export type {
  CreateNoticePayload,
  MandatoryNotice,
  NoticeCandidate,
  NoticeDetail,
  NoticeRecipient,
  PendingNotice,
} from './model/types'
export {
  noticeKeys,
  useAckNotice,
  useArchiveNotice,
  useCreateNotice,
  useNoticeCandidates,
  useNoticeDetail,
  useNotices,
  usePendingNotices,
} from './model/queries'
export { recipientsText } from './lib/recipients-text'
