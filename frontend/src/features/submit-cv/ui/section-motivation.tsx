import { Controller, useFormContext } from 'react-hook-form'
import { CV_DISLIKES, CV_FAVOURITE_TASKS } from '@/entities/cv-application'
import { MAX_LONG_TEXT_LENGTH, type CvFormValues } from '../model/schema'
import { CheckboxGroup, LongAnswer, SectionCard } from './form-controls'

// Long answers are advisory-length only: the counter turns amber below the
// recommendation but never blocks submitting.
const RECOMMENDED_LENGTH = 200

export function SectionMotivation({ id, title }: { id: string; title: string }) {
  const {
    control,
    register,
    watch,
    formState: { errors },
  } = useFormContext<CvFormValues>()

  return (
    <SectionCard id={id} title={title}>
      <LongAnswer
        id="attraction"
        label="4.1. Что вас привлекло в нашей вакансии?"
        value={watch('motivation.attraction')}
        recommended={RECOMMENDED_LENGTH}
        limit={MAX_LONG_TEXT_LENGTH}
        error={errors.motivation?.attraction?.message}
        registration={register('motivation.attraction')}
      />

      <Controller
        control={control}
        name="motivation.favouriteTasks"
        render={({ field }) => (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-muted-foreground">
              4.2. Какие задачи вам нравится выполнять больше всего?
              <span className="text-destructive">*</span>
            </span>
            <CheckboxGroup
              options={CV_FAVOURITE_TASKS}
              selected={field.value.selected}
              onSelectedChange={(selected) =>
                field.onChange({ ...field.value, selected })
              }
              other={field.value.other}
              onOtherChange={(other) => field.onChange({ ...field.value, other })}
              // «Другое:» has its own length rule, and its message has nowhere
              // else to appear — the group renders one error line for both.
              error={
                errors.motivation?.favouriteTasks?.selected?.message ??
                errors.motivation?.favouriteTasks?.other?.message
              }
            />
          </div>
        )}
      />

      <LongAnswer
        id="plans"
        label="4.3. Сколько времени планируете работать в данной должности? Ваши дальнейшие профессиональные планы?"
        value={watch('motivation.plans')}
        recommended={RECOMMENDED_LENGTH}
        limit={MAX_LONG_TEXT_LENGTH}
        error={errors.motivation?.plans?.message}
        registration={register('motivation.plans')}
      />

      <Controller
        control={control}
        name="motivation.dislikes"
        render={({ field }) => (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-muted-foreground">
              4.4. Что вам не нравилось на предыдущей работе (или учёбе)?
              <span className="text-destructive">*</span>
            </span>
            <CheckboxGroup
              options={CV_DISLIKES}
              selected={field.value.selected}
              onSelectedChange={(selected) =>
                field.onChange({ ...field.value, selected })
              }
              other={field.value.other}
              onOtherChange={(other) => field.onChange({ ...field.value, other })}
              error={
                errors.motivation?.dislikes?.selected?.message ??
                errors.motivation?.dislikes?.other?.message
              }
            />
          </div>
        )}
      />
    </SectionCard>
  )
}
