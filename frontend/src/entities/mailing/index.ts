export type {
  Mailing,
  MailingTemplate,
  Placeholder,
  MailingAudienceKind,
  MailingStatus,
  SaveMailingPayload,
} from './model/types'
export {
  mailingKeys,
  useMailings,
  useMailingTemplates,
} from './model/queries'
export {
  useCreateMailing,
  useUpdateMailing,
  useDeleteMailing,
  useSendMailing,
  useCancelMailing,
  useSaveTemplate,
  useResetTemplate,
} from './model/mutations'
