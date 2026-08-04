import { useFormContext } from 'react-hook-form'
import type { CvFormValues } from '../model/schema'
import { InfoBanner, LongAnswer, SectionCard } from './form-controls'

// Behavioural answers are long-form and advisory in length — the counter nudges
// towards 300 characters, nothing here blocks submitting.
const RECOMMENDED_LENGTH = 300

const QUESTIONS = [
  {
    name: 'behavioural.hardestSituation',
    label:
      '4.1. Самая сложная рабочая (или учебная) ситуация. Что произошло? Как вы поступили? Чем закончилось?',
  },
  {
    name: 'behavioural.biggestMistake',
    label: '4.2. Ваша самая большая ошибка. Что вы сделали после? Что изменили?',
  },
  {
    name: 'behavioural.conflict',
    label:
      '4.3. Конфликт или разногласие с коллегой, клиентом, однокурсником. Как вы себя вели?',
  },
  {
    name: 'behavioural.extraResponsibility',
    label: '4.4. Случай, когда вы взяли ответственность сверх своих обязанностей.',
  },
  {
    name: 'behavioural.achievement',
    label: '4.5. Достижение, которым вы гордитесь больше всего, и почему.',
  },
] as const

export function SectionBehaviour({ id, title }: { id: string; title: string }) {
  const { register, watch } = useFormContext<CvFormValues>()

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        Отвечайте по схеме Ситуация → Действие → Результат. Реальные истории
        ценятся выше общих ответов.
      </InfoBanner>
      {QUESTIONS.map((question) => (
        <LongAnswer
          key={question.name}
          id={question.name}
          label={question.label}
          value={watch(question.name)}
          recommended={RECOMMENDED_LENGTH}
          registration={register(question.name)}
        />
      ))}
    </SectionCard>
  )
}
