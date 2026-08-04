import { z } from 'zod'
import {
  CV_DISLIKES,
  CV_FAVOURITE_TASKS,
  CV_LANGUAGE_LEVEL_MAX,
  CV_LANGUAGE_LEVEL_MIN,
  CV_RELATIVE_CONVICTION_ANSWERS,
  CV_SELF_RATING_MAX,
  CV_SELF_RATING_MIN,
  CV_SELF_RATING_TRAITS,
  type CreateCvApplicationPayload,
} from '@/entities/cv-application'
import { BIRTH_DATE_REGEX, isValidKgPhone, normalizeKgPhone } from '@/shared/lib'

// Wording taken from the mockups so the form reads the same as it was designed.
export const REQUIRED_MESSAGE = 'Не должно быть пустым'
const AT_LEAST_ONE_ROW = 'Добавьте хотя бы одну запись'
const DATE_MESSAGE = 'Укажите дату'

const requiredText = z.string().trim().min(1, REQUIRED_MESSAGE)
const optionalText = z.string().trim()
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
  achievements: optionalText,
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

export const cvFormSchema = z.object({
  // Held as a File so the same object can be previewed and uploaded.
  photo: z.instanceof(File, { error: 'Прикрепите фотографию' }),

  lastName: requiredText,
  firstName: requiredText,
  middleName: optionalText,
  birthDate: isoDate,
  city: requiredText,
  district: optionalText,
  // Stored in the display form «+996 XXX XXX XXX»; canonicalised on submit.
  phone: z.string().refine(isValidKgPhone, 'Неверный номер телефона'),
  vacancy: requiredText,

  education: z.array(educationRow).min(1, AT_LEAST_ONE_ROW),
  languages: z.array(languageRow).min(1, AT_LEAST_ONE_ROW),
  experience: z.array(experienceRow).min(1, AT_LEAST_ONE_ROW),

  motivation: z.object({
    attraction: optionalText,
    favouriteTasks: checkboxGroupWithOther(CV_FAVOURITE_TASKS),
    plans: optionalText,
    dislikes: checkboxGroupWithOther(CV_DISLIKES),
  }),

  behavioural: z.object({
    hardestSituation: optionalText,
    biggestMistake: optionalText,
    conflict: optionalText,
    extraResponsibility: optionalText,
    achievement: optionalText,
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
      example: optionalText,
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

  aboutMe: optionalText,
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
