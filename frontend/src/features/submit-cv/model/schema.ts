import { z } from 'zod'
import {
  CV_DISLIKES,
  CV_FAVOURITE_TASKS,
  CV_GENDERS,
  CV_LANGUAGE_LEVEL_MAX,
  CV_LANGUAGE_LEVEL_MIN,
  CV_RELATIVE_CONVICTION_ANSWERS,
  CV_SELF_RATING_MAX,
  CV_SELF_RATING_MIN,
  CV_SELF_RATING_TRAITS,
  type CreateCvApplicationPayload,
  type CvGender,
} from '@/entities/cv-application'
import { BIRTH_DATE_REGEX, isValidKgPhone, normalizeKgPhone } from '@/shared/lib'

// Wording taken from the mockups so the form reads the same as it was designed.
export const REQUIRED_MESSAGE = 'Не должно быть пустым'
const AT_LEAST_ONE_ROW = 'Добавьте хотя бы одну запись'
const DATE_MESSAGE = 'Укажите дату'

// Mirror of MAX_TEXT_LENGTH / MAX_LONG_TEXT_LENGTH in the DTO. Without them the
// backend is the first to notice an over-long answer, and it can only reply with
// a generic 400 — the form would then blame «обязательные поля» while the real
// problem is a pasted list three screens long in one specific box.
export const MAX_TEXT_LENGTH = 255
export const MAX_LONG_TEXT_LENGTH = 5000
const tooLong = (limit: number): string => `Не длиннее ${limit} символов`

const requiredText = z
  .string()
  .trim()
  .min(1, REQUIRED_MESSAGE)
  .max(MAX_TEXT_LENGTH, tooLong(MAX_TEXT_LENGTH))
const optionalText = z.string().trim().max(MAX_TEXT_LENGTH, tooLong(MAX_TEXT_LENGTH))
// The free-form boxes: essays, achievement stories, lists of publications.
const optionalLongText = z
  .string()
  .trim()
  .max(MAX_LONG_TEXT_LENGTH, tooLong(MAX_LONG_TEXT_LENGTH))
const isoDate = z.string().regex(BIRTH_DATE_REGEX, DATE_MESSAGE)

const educationRow = z
  .object({
    institution: requiredText,
    speciality: optionalText,
    form: optionalText,
    startDate: isoDate,
    // Empty while «Ещё учусь» is ticked; required otherwise.
    endDate: z.string(),
    stillStudying: z.boolean(),
  })
  .refine((row) => row.stillStudying || BIRTH_DATE_REGEX.test(row.endDate), {
    message: DATE_MESSAGE,
    path: ['endDate'],
  })

const languageRow = z.object({
  language: requiredText,
  level: z
    .number({ error: REQUIRED_MESSAGE })
    .int()
    .min(CV_LANGUAGE_LEVEL_MIN, REQUIRED_MESSAGE)
    .max(CV_LANGUAGE_LEVEL_MAX),
})

const experienceRow = z.object({
  organization: requiredText,
  startDate: z.string(),
  endDate: z.string(),
  position: optionalText,
  achievements: optionalLongText,
  leaveReason: optionalText,
})

const familyRow = z.object({
  relation: requiredText,
  fullName: requiredText,
  birthDate: isoDate,
  workplace: optionalText,
})

// «Другое:» lets a group be answered with free text alone, so the group counts
// as answered when either side is filled.
const checkboxGroupWithOther = <T extends readonly [string, ...string[]]>(
  options: T,
) =>
  z
    .object({
      selected: z.array(z.enum(options)),
      other: optionalText,
    })
    .refine((group) => group.selected.length > 0 || group.other.length > 0, {
      message: REQUIRED_MESSAGE,
      path: ['selected'],
    })

// The personnel-record half of «Раздел 1». Only «Пол» is required: it is a
// two-option pick, while the rest are facts a candidate may not have to hand.
const personalGroup = z.object({
  gender: z.enum(CV_GENDERS, { error: REQUIRED_MESSAGE }),
  nationality: optionalText,
  citizenship: optionalText,
  passportNumber: optionalText,
  passportIssuedBy: optionalText,
  homeAddress: optionalText,
})

// «Раздел 2. Дополнительные сведения» — all optional, see CvServiceRecord. The
// six that can run to a list of entries get the long limit, mirroring the DTO.
const serviceRecordGroup = z.object({
  party: optionalText,
  academicDegree: optionalText,
  scientificWorks: optionalLongText,
  professionalDevelopment: optionalLongText,
  concurrentEmployment: optionalLongText,
  staysAbroad: optionalLongText,
  electedBodies: optionalLongText,
  governmentAwards: optionalLongText,
  specialTitles: optionalText,
  militaryService: optionalText,
  militaryOffice: optionalText,
})

export const cvFormSchema = z.object({
  // Held as a File so the same object can be previewed and uploaded.
  photo: z.instanceof(File, { error: 'Прикрепите фотографию' }),

  lastName: requiredText,
  firstName: requiredText,
  middleName: optionalText,
  birthDate: isoDate,
  city: requiredText,
  district: optionalText,
  // Stored in the display form «+996 (XXX) XX-XX-XX» (drafts saved earlier may
  // hold «+996 XXX XXX XXX» — the field reads both); canonicalised on submit.
  phone: z.string().refine(isValidKgPhone, 'Неверный номер телефона'),
  vacancy: requiredText,
  personal: personalGroup,
  serviceRecord: serviceRecordGroup,

  education: z.array(educationRow).min(1, AT_LEAST_ONE_ROW),
  languages: z.array(languageRow).min(1, AT_LEAST_ONE_ROW),
  experience: z.array(experienceRow).min(1, AT_LEAST_ONE_ROW),

  motivation: z.object({
    attraction: optionalLongText,
    favouriteTasks: checkboxGroupWithOther(CV_FAVOURITE_TASKS),
    plans: optionalLongText,
    dislikes: checkboxGroupWithOther(CV_DISLIKES),
  }),

  behavioural: z.object({
    hardestSituation: optionalLongText,
    biggestMistake: optionalLongText,
    conflict: optionalLongText,
    extraResponsibility: optionalLongText,
    achievement: optionalLongText,
  }),

  // Fixed-length rows rendered from CV_SELF_RATING_TRAITS; every trait scored.
  selfRatings: z.array(
    z.object({
      trait: z.enum(CV_SELF_RATING_TRAITS),
      score: z
        .number({ error: REQUIRED_MESSAGE })
        .int()
        .min(CV_SELF_RATING_MIN, REQUIRED_MESSAGE)
        .max(CV_SELF_RATING_MAX),
      example: optionalLongText,
    }),
  ),

  family: z.array(familyRow).min(1, AT_LEAST_ONE_ROW),
  relativesConvicted: z.enum(CV_RELATIVE_CONVICTION_ANSWERS, {
    error: REQUIRED_MESSAGE,
  }),

  // Every attachment is optional; the form only checks type and size when one
  // is picked, which the picker does before it reaches the form state.
  documents: z.object({
    diploma: z.instanceof(File).optional(),
    criminalRecord: z.instanceof(File).optional(),
    narcology: z.instanceof(File).optional(),
  }),

  aboutMe: optionalLongText,
  consent: z.literal(true, { error: 'Подтвердите согласие' }),
})

export type CvFormValues = z.input<typeof cvFormSchema>

// Blank rows the «Добавить» buttons append.
export const emptyEducationRow = (): CvFormValues['education'][number] => ({
  institution: '',
  speciality: '',
  form: '',
  startDate: '',
  endDate: '',
  stillStudying: false,
})

export const emptyLanguageRow = (): CvFormValues['languages'][number] => ({
  language: '',
  level: null as unknown as number,
})

export const emptyExperienceRow = (): CvFormValues['experience'][number] => ({
  organization: '',
  startDate: '',
  endDate: '',
  position: '',
  achievements: '',
  leaveReason: '',
})

// Blank answer groups. «Пол» has no blank value, so it starts unselected and
// the schema rejects the form until the candidate picks one.
export const emptyPersonal = (): CvFormValues['personal'] => ({
  gender: undefined as unknown as CvGender,
  nationality: '',
  citizenship: '',
  passportNumber: '',
  passportIssuedBy: '',
  homeAddress: '',
})

export const emptyServiceRecord = (): CvFormValues['serviceRecord'] => ({
  party: '',
  academicDegree: '',
  scientificWorks: '',
  professionalDevelopment: '',
  concurrentEmployment: '',
  staysAbroad: '',
  electedBodies: '',
  governmentAwards: '',
  specialTitles: '',
  militaryService: '',
  militaryOffice: '',
})

export const emptyFamilyRow = (): CvFormValues['family'][number] => ({
  relation: '',
  fullName: '',
  birthDate: '',
  workplace: '',
})

// An untouched questionnaire. The rated section starts with one row per trait,
// because that list is fixed by the questions themselves.
export const emptyCvForm = (): CvFormValues => ({
  photo: undefined as unknown as File,
  lastName: '',
  firstName: '',
  middleName: '',
  birthDate: '',
  city: '',
  district: '',
  phone: '',
  vacancy: '',
  personal: emptyPersonal(),
  serviceRecord: emptyServiceRecord(),
  education: [emptyEducationRow()],
  languages: [emptyLanguageRow()],
  experience: [emptyExperienceRow()],
  motivation: {
    attraction: '',
    favouriteTasks: { selected: [], other: '' },
    plans: '',
    dislikes: { selected: [], other: '' },
  },
  behavioural: {
    hardestSituation: '',
    biggestMistake: '',
    conflict: '',
    extraResponsibility: '',
    achievement: '',
  },
  selfRatings: CV_SELF_RATING_TRAITS.map((trait) => ({
    trait,
    score: null as unknown as number,
    example: '',
  })),
  family: [emptyFamilyRow()],
  relativesConvicted: undefined as unknown as 'no',
  documents: {},
  aboutMe: '',
  consent: false as unknown as true,
})

// Everything in this questionnaire is personal, but a passport is the document
// that proves who somebody is, and /apply is a public page that its own storage
// comment says «may well be filled in on a shared computer» — so the two
// passport boxes are the one thing never written to that computer's disk. The
// form says so under them, and re-typing them after a reload is a small price.
// The values as they may be written to the draft store.
export function forDraft(values: CvFormValues): CvFormValues {
  return {
    ...values,
    personal: { ...values.personal, passportNumber: '', passportIssuedBy: '' },
  }
}

// A draft saved before a section was added has none of that section's keys, and
// mounting the form on it would hand `undefined` to every input inside it. The
// blanks are filled in here instead of discarding the draft: a candidate half
// way through nine sections should not lose the lot because a question was
// added. Only absent keys are filled — an answered field is never touched.
export function withAddedSections(values: CvFormValues): CvFormValues {
  const blank = emptyCvForm()
  return {
    ...values,
    personal: { ...blank.personal, ...values.personal },
    serviceRecord: { ...blank.serviceRecord, ...values.serviceRecord },
  }
}

// Optional text is stored as "" by the inputs but as null by the API, so the
// two are reconciled in one place rather than at every field.
const orNull = (value: string): string | null => {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

// Turns validated form values into the request payload. Kept apart from the
// schema so validation stays readable and this mapping stays testable.
export function toCvPayload(values: CvFormValues): CreateCvApplicationPayload {
  return {
    lastName: values.lastName.trim(),
    firstName: values.firstName.trim(),
    middleName: orNull(values.middleName),
    birthDate: values.birthDate,
    city: values.city,
    district: orNull(values.district),
    phone: normalizeKgPhone(values.phone),
    vacancy: values.vacancy,
    personal: {
      gender: values.personal.gender,
      nationality: orNull(values.personal.nationality),
      citizenship: orNull(values.personal.citizenship),
      passportNumber: orNull(values.personal.passportNumber),
      passportIssuedBy: orNull(values.personal.passportIssuedBy),
      homeAddress: orNull(values.personal.homeAddress),
    },
    serviceRecord: {
      party: orNull(values.serviceRecord.party),
      academicDegree: orNull(values.serviceRecord.academicDegree),
      scientificWorks: orNull(values.serviceRecord.scientificWorks),
      professionalDevelopment: orNull(
        values.serviceRecord.professionalDevelopment,
      ),
      concurrentEmployment: orNull(values.serviceRecord.concurrentEmployment),
      staysAbroad: orNull(values.serviceRecord.staysAbroad),
      electedBodies: orNull(values.serviceRecord.electedBodies),
      governmentAwards: orNull(values.serviceRecord.governmentAwards),
      specialTitles: orNull(values.serviceRecord.specialTitles),
      militaryService: orNull(values.serviceRecord.militaryService),
      militaryOffice: orNull(values.serviceRecord.militaryOffice),
    },
    education: values.education.map((row) => ({
      institution: row.institution.trim(),
      speciality: orNull(row.speciality),
      form: orNull(row.form),
      startDate: row.startDate,
      endDate: row.stillStudying ? null : row.endDate,
      stillStudying: row.stillStudying,
    })),
    languages: values.languages.map((row) => ({
      language: row.language.trim(),
      level: row.level,
    })),
    experience: values.experience.map((row) => ({
      organization: row.organization.trim(),
      startDate: orNull(row.startDate),
      endDate: orNull(row.endDate),
      position: orNull(row.position),
      achievements: orNull(row.achievements),
      leaveReason: orNull(row.leaveReason),
    })),
    motivation: {
      attraction: orNull(values.motivation.attraction),
      favouriteTasks: values.motivation.favouriteTasks.selected,
      favouriteTasksOther: orNull(values.motivation.favouriteTasks.other),
      plans: orNull(values.motivation.plans),
      dislikes: values.motivation.dislikes.selected,
      dislikesOther: orNull(values.motivation.dislikes.other),
    },
    behavioural: {
      hardestSituation: orNull(values.behavioural.hardestSituation),
      biggestMistake: orNull(values.behavioural.biggestMistake),
      conflict: orNull(values.behavioural.conflict),
      extraResponsibility: orNull(values.behavioural.extraResponsibility),
      achievement: orNull(values.behavioural.achievement),
    },
    selfRatings: values.selfRatings.map((row) => ({
      trait: row.trait,
      score: row.score,
      example: orNull(row.example),
    })),
    family: values.family.map((row) => ({
      relation: row.relation.trim(),
      fullName: row.fullName.trim(),
      birthDate: row.birthDate,
      workplace: orNull(row.workplace),
    })),
    relativesConvicted: values.relativesConvicted,
    aboutMe: orNull(values.aboutMe),
    consent: true,
  }
}
