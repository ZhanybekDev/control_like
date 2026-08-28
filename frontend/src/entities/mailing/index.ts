export type {
  Mailing,
  MailingTemplate,
  MailingScheduleRow,
  Placeholder,
  MailingAudienceKind,
  MailingStatus,
  SaveMailingPayload,
} from './model/types'
export {
  mailingKeys,
  useMailings,
  useMailingTemplates,
  useMailingSchedules,
} from './model/queries'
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
