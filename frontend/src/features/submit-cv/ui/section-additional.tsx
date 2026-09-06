import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Input } from '@/shared/ui'
import type { CvFormValues } from '../model/schema'
import { Field, InfoBanner, LongAnswer, SectionCard } from './form-controls'

// «Раздел 2. Дополнительные сведения» — the служебные questions of the classic
// личный листок по учёту кадров. Every one is optional, so the section carries
// no validation of its own; the banner says so, because a form full of empty
// required-looking boxes reads as unfinished.

type ServiceRecordField = keyof CvFormValues['serviceRecord']

// `short` is a one-line answer, `long` a list of entries that needs a textarea.
type Question =
  | { kind: 'short'; labelKey: string; placeholderKey: string }
  | { kind: 'long'; labelKey: string }

// A `Record` over the field set rather than two arrays: a missing question then
// fails to compile instead of quietly never being asked. Declaration order is
// render order — the five one-liners first, then the six long answers.
const QUESTIONS: Record<ServiceRecordField, Question> = {
  party: {
    kind: 'short',
    labelKey: 'cvForm.service.party',
    placeholderKey: 'cvForm.service.partyPlaceholder',
  },
  academicDegree: {
    kind: 'short',
    labelKey: 'cvForm.service.degree',
    placeholderKey: 'cvForm.service.degreePlaceholder',
  },
  specialTitles: {
    kind: 'short',
    labelKey: 'cvForm.service.rank',
    placeholderKey: 'cvForm.service.rankPlaceholder',
  },
  militaryService: {
    kind: 'short',
    labelKey: 'cvForm.service.military',
    placeholderKey: 'cvForm.service.militaryPlaceholder',
  },
  militaryOffice: {
    kind: 'short',
    labelKey: 'cvForm.service.militaryOffice',
    placeholderKey: 'cvForm.service.militaryOfficePlaceholder',
  },
  scientificWorks: {
    kind: 'long',
    labelKey: 'cvForm.service.scientificWorks',
  },
  professionalDevelopment: {
    kind: 'long',
    labelKey: 'cvForm.service.development',
  },
  concurrentEmployment: {
    kind: 'long',
    labelKey: 'cvForm.service.concurrent',
  },
  staysAbroad: {
    kind: 'long',
    labelKey: 'cvForm.service.abroad',
  },
  electedBodies: {
    kind: 'long',
    labelKey: 'cvForm.service.electedBodies',
  },
  governmentAwards: {
    kind: 'long',
    labelKey: 'cvForm.service.awards',
  },
}

type QuestionEntry<K extends Question['kind']> = [
  ServiceRecordField,
  Extract<Question, { kind: K }>,
]

const entries = Object.entries(QUESTIONS) as [ServiceRecordField, Question][]
const isKind =
  <K extends Question['kind']>(kind: K) =>
  (entry: [ServiceRecordField, Question]): entry is QuestionEntry<K> =>
    entry[1].kind === kind

const SHORT_QUESTIONS = entries.filter(isKind('short'))
const LONG_QUESTIONS = entries.filter(isKind('long'))

export function SectionAdditional({
  id,
  title,
}: {
  id: string
  title: string
}) {
  const { t } = useTranslation()
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<CvFormValues>()

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        Все поля этого раздела необязательные. Если вопрос к вам не относится —
        оставьте поле пустым.
      </InfoBanner>

      <div className="grid gap-4 sm:grid-cols-2">
        {SHORT_QUESTIONS.map(([name, question]) => (
          <Field
            key={name}
            id={name}
            label={t(question.labelKey)}
            error={errors.serviceRecord?.[name]?.message}
          >
            <Input
              id={name}
              placeholder={t(question.placeholderKey)}
              aria-invalid={!!errors.serviceRecord?.[name]}
              {...register(`serviceRecord.${name}`)}
            />
          </Field>
        ))}
      </div>

      {LONG_QUESTIONS.map(([name, question]) => (
        <LongAnswer
          key={name}
          id={name}
          label={t(question.labelKey)}
          value={watch(`serviceRecord.${name}`)}
          error={errors.serviceRecord?.[name]?.message}
          registration={register(`serviceRecord.${name}`)}
        />
      ))}
    </SectionCard>
  )
}
