import { useFormContext } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { MAX_LONG_TEXT_LENGTH, type CvFormValues } from '../model/schema'
import { InfoBanner, LongAnswer, SectionCard } from './form-controls'

// Behavioural answers are long-form and advisory in length — the counter nudges
// towards 300 characters, nothing here blocks submitting below that.
const RECOMMENDED_LENGTH = 300

// Keyed by field rather than listed, so a question added to the answers document
// without wording here fails to compile instead of never being asked.
const QUESTIONS: Record<keyof CvFormValues['behavioural'], string> = {
  hardestSituation:
    '5.1. Самая сложная рабочая (или учебная) ситуация. Что произошло? Как вы поступили? Чем закончилось?',
  biggestMistake:
    '5.2. Ваша самая большая ошибка. Что вы сделали после? Что изменили?',
  conflict:
    '5.3. Конфликт или разногласие с коллегой, клиентом, однокурсником. Как вы себя вели?',
  extraResponsibility:
    '5.4. Случай, когда вы взяли ответственность сверх своих обязанностей.',
  achievement: '5.5. Достижение, которым вы гордитесь больше всего, и почему.',
}

const entries = Object.entries(QUESTIONS) as [
  keyof CvFormValues['behavioural'],
  string,
][]

export function SectionBehaviour({ id, title }: { id: string; title: string }) {
  const { t } = useTranslation()
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<CvFormValues>()

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        {t('cvForm.otvechaytePoShemeSituaciya')}
      </InfoBanner>
      {entries.map(([field, label]) => (
        <LongAnswer
          key={field}
          id={field}
          label={label}
          value={watch(`behavioural.${field}`)}
          recommended={RECOMMENDED_LENGTH}
          limit={MAX_LONG_TEXT_LENGTH}
          error={errors.behavioural?.[field]?.message}
          registration={register(`behavioural.${field}`)}
        />
      ))}
    </SectionCard>
  )
}
