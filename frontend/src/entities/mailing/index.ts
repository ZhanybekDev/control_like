export type {
  Mailing,
  MailingAudienceKind,
  MailingStatus,
  SaveMailingPayload,
} from './model/types'
export { mailingKeys, useMailings } from './model/queries'
export {
  useCreateMailing,
  useUpdateMailing,
  useDeleteMailing,
  useSendMailing,
  useCancelMailing,
} from './model/mutations'
