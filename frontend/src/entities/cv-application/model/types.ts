import type {
  CvDocumentKind,
  CvGender,
  CvRelativeConvictionAnswer,
} from './questionnaire'

// Review state of a candidate questionnaire.
export const CV_STATUSES = ['new', 'reviewed', 'invited', 'rejected'] as const
export type CvStatus = (typeof CV_STATUSES)[number]

export const CV_STATUS_LABELS: Record<CvStatus, string> = {
  new: 'Новая',
  reviewed: 'Рассмотрена',
  invited: 'Приглашён',
  rejected: 'Отказ',
}

export interface CvEducationEntry {
  institution: string
  speciality: string | null
  form: string | null
  startDate: string
  endDate: string | null
  stillStudying: boolean
}

export interface CvLanguageEntry {
  language: string
  level: number
}

export interface CvExperienceEntry {
  organization: string
  startDate: string | null
  endDate: string | null
  position: string | null
  achievements: string | null
  leaveReason: string | null
}

// Age is derived from `birthDate` on display, never stored — the two could
// otherwise disagree as the record ages.
export interface CvFamilyMember {
  relation: string
  fullName: string
  birthDate: string
  workplace: string | null
}

export interface CvSelfRating {
  trait: string
  score: number
  example: string | null
}

export interface CvMotivation {
  attraction: string | null
  favouriteTasks: string[]
  favouriteTasksOther: string | null
  plans: string | null
  dislikes: string[]
  dislikesOther: string | null
}

export interface CvBehavioural {
  hardestSituation: string | null
  biggestMistake: string | null
  conflict: string | null
  extraResponsibility: string | null
  achievement: string | null
}

// The identity questions of «Раздел 1» that are not columns. `gender` is
// nullable although the form requires it: questionnaires submitted before this
// section existed were never asked, and they are still read here.
export interface CvPersonal {
  gender: CvGender | null
  nationality: string | null
  citizenship: string | null
  passportNumber: string | null
  passportIssuedBy: string | null
  homeAddress: string | null
}

// «Раздел 2. Дополнительные сведения» — every answer optional.
export interface CvServiceRecord {
  party: string | null
  academicDegree: string | null
  scientificWorks: string | null
  professionalDevelopment: string | null
  concurrentEmployment: string | null
  staysAbroad: string | null
  electedBodies: string | null
  governmentAwards: string | null
  specialTitles: string | null
  militaryService: string | null
  militaryOffice: string | null
}

// «Раздел 2» as the admin reads it: shortened labels, shared by the detail
// dialog and the printable CV so the two cannot drift. The full question
// wording stays in the form.
//
// A `Record` over the key set, not a list of `{key, label}`: a list only proves
// that the keys it uses exist, while this fails to compile the moment a question
// is added to `CvServiceRecord` without a label — the alternative is a new
// question that is stored and never shown in the personnel document. Iteration
// order is declaration order, which is the order of the form.
export const CV_SERVICE_RECORD_LABELS: Record<keyof CvServiceRecord, string> = {
  party: 'Партийность',
  academicDegree: 'Учёная степень, звание',
  specialTitles: 'Ранг, классный чин, спец. звание',
  militaryService: 'Воинская обязанность, звание, ВУС',
  militaryOffice: 'Военный комиссариат',
  scientificWorks: 'Научные труды и изобретения',
  professionalDevelopment: 'Повышение квалификации',
  concurrentEmployment: 'Работа по совместительству',
  staysAbroad: 'Пребывание за границей',
  electedBodies: 'Участие в выборных органах',
  governmentAwards: 'Правительственные награды',
}

// The same set as ordered pairs, for rendering. Derived, so it can never miss a
// question the labels define.
export const CV_SERVICE_RECORD_QUESTIONS: readonly {
  key: keyof CvServiceRecord
  label: string
}[] = Object.entries(CV_SERVICE_RECORD_LABELS).map(([key, label]) => ({
  key: key as keyof CvServiceRecord,
  label,
}))

// Mirrors the backend `answers` jsonb document.
export interface CvAnswers {
  personal: CvPersonal
  serviceRecord: CvServiceRecord
  education: CvEducationEntry[]
  languages: CvLanguageEntry[]
  experience: CvExperienceEntry[]
  motivation: CvMotivation
  behavioural: CvBehavioural
  selfRatings: CvSelfRating[]
  family: CvFamilyMember[]
  relativesConvicted: CvRelativeConvictionAnswer
  aboutMe: string | null
  consent: boolean
}

// Which attachments exist, without their bytes.
export interface CvDocumentInfo {
  kind: CvDocumentKind
  fileName: string
  mime: string
}

// A row of the admin list — the queryable columns, without the answers document.
export interface CvApplicationSummary {
  id: number
  status: CvStatus
  lastName: string
  firstName: string
  middleName: string | null
  birthDate: string
  city: string
  district: string | null
  phone: string
  vacancy: string
  photoMime: string
  createdAt: string
  updatedAt: string
}

// The full questionnaire, as returned by the detail endpoint.
export interface CvApplication extends CvApplicationSummary {
  answers: CvAnswers
  documents: CvDocumentInfo[]
}

// The payload the public form posts, as the `payload` part of the multipart
// request. Photo and attachments travel as sibling file parts.
//
// `personal.gender` narrows to a real answer: the stored type admits null for
// the sake of older questionnaires, but the form must never post one.
export interface CreateCvApplicationPayload
  extends Omit<
      CvApplicationSummary,
      'id' | 'status' | 'photoMime' | 'createdAt' | 'updatedAt'
    >,
    Omit<CvAnswers, 'personal'> {
  personal: CvPersonal & { gender: CvGender }
}
