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
  usedWhere: string | null
}

export interface CvExperienceEntry {
  organization: string
  startDate: string | null
  endDate: string | null
  position: string | null
  achievements: string | null
  leaveReason: string | null
}

export interface CvSelfRating {
  trait: string
  score: number
  example: string | null
}

export interface CvPriority {
  item: string
  rank: number
}

export interface CvMotivation {
  attraction: string | null
  favouriteTasks: string[]
  favouriteTasksOther: string | null
  plans: string | null
}

export interface CvBehavioural {
  hardestSituation: string | null
  biggestMistake: string | null
  conflict: string | null
  extraResponsibility: string | null
  achievement: string | null
}

// Mirrors the backend `answers` jsonb document.
export interface CvAnswers {
  interests: string[]
  interestsReason: string | null
  education: CvEducationEntry[]
  languages: CvLanguageEntry[]
  experience: CvExperienceEntry[]
  motivation: CvMotivation
  behavioural: CvBehavioural
  selfRatings: CvSelfRating[]
  priorities: CvPriority[]
  dislikes: string[]
  dislikesOther: string | null
  aboutMe: string | null
  consent: boolean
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
  email: string
  vacancy: string
  shift: string
  minSalary: number | null
  desiredSalary: number | null
  availableFrom: string | null
  photoMime: string
  createdAt: string
  updatedAt: string
}

// The full questionnaire, as returned by the detail endpoint.
export interface CvApplication extends CvApplicationSummary {
  answers: CvAnswers
}

// The payload the public form posts, as the `payload` part of the multipart
// request. Photo travels as the sibling `photo` file part.
export interface CreateCvApplicationPayload
  extends Omit<
      CvApplicationSummary,
      'id' | 'status' | 'photoMime' | 'createdAt' | 'updatedAt'
    >,
    CvAnswers {}
