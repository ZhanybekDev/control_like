export type {
  CreateNoticePayload,
  MandatoryNotice,
  NoticeDetail,
  NoticeRecipient,
  PendingNotice,
} from './model/types'
export {
  noticeKeys,
  useAckNotice,
  useArchiveNotice,
  useCreateNotice,
  useNoticeDetail,
  useNotices,
  usePendingNotices,
} from './model/queries'
export { recipientsText } from './lib/recipients-text'
