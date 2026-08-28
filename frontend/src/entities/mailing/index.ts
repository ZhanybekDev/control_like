export type {
  Mailing,
  MailingRow,
  MailingTemplate,
  MailingScheduleRow,
  MailingTrigger,
  Placeholder,
  MailingAudienceKind,
  MailingStatus,
  SaveMailingPayload,
} from './model/types'
export { mailingKeys, useMailingList } from './model/queries'
export {
  useCreateMailing,
  useUpdateMailing,
  useDeleteMailing,
  useSendMailing,
  useCancelMailing,
  useSaveTemplate,
  useResetTemplate,
  useSaveSchedule,
  useResetSchedule,
} from './model/mutations'
