import { useFormContext } from 'react-hook-form'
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
  | { kind: 'short'; label: string; placeholder: string }
  | { kind: 'long'; label: string }

// A `Record` over the field set rather than two arrays: a missing question then
// fails to compile instead of quietly never being asked. Declaration order is
// render order — the five one-liners first, then the six long answers.
const QUESTIONS: Record<ServiceRecordField, Question> = {
  party: {
    kind: 'short',
    label: 'Партийность',
    placeholder: 'Беспартийный',
  },
  academicDegree: {
    kind: 'short',
    label: 'Учёная степень, учёное звание',
    placeholder: 'Кандидат экономических наук',
  },
  specialTitles: {
    kind: 'short',
    label: 'Дипломатический ранг, классный чин или иное специальное звание',
    placeholder: 'Советник государственной службы 3 класса',
  },
  militaryService: {
    kind: 'short',
    label: 'Отношение к воинской обязанности, воинское звание и ВУС',
    placeholder: 'Военнообязанный, рядовой, ВУС-100',
  },
  militaryOffice: {
    kind: 'short',
    label: 'Наименование военного комиссариата',
    placeholder: 'Военный комиссариат Первомайского района г. Бишкек',
  },
  scientificWorks: {
    kind: 'long',
    label: 'Какие имеете научные труды и изобретения',
  },
  professionalDevelopment: {
    kind: 'long',
    label:
      'Повышение квалификации: где, когда и по какой программе обучались, какой документ получили',
  },
  concurrentEmployment: {
    kind: 'long',
    label: 'Работа по совместительству: организация, должность, период',
  },
  staysAbroad: {
    kind: 'long',
    label:
      'Пребывание за границей: работа, служебная командировка, поездка с делегацией — страна, период и цель',
  },
  electedBodies: {
    kind: 'long',
    label:
      'Участие в международных, межреспубликанских, краевых, областных, городских, районных государственных и других выборных органах',
  },
  governmentAwards: {
    kind: 'long',
    label: 'Какие имеете правительственные награды',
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
            label={question.label}
            error={errors.serviceRecord?.[name]?.message}
          >
            <Input
              id={name}
              placeholder={question.placeholder}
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
          label={question.label}
          value={watch(`serviceRecord.${name}`)}
          error={errors.serviceRecord?.[name]?.message}
          registration={register(`serviceRecord.${name}`)}
        />
      ))}
    </SectionCard>
  )
}
