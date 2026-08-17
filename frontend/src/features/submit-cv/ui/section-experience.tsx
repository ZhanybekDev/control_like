import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import { DatePicker, Input, Textarea } from '@/shared/ui'
import { emptyExperienceRow, type CvFormValues } from '../model/schema'
import {
  Field,
  InfoBanner,
  RepeatableBlock,
  RowCard,
  SectionCard,
} from './form-controls'

export function SectionExperience({ id, title }: { id: string; title: string }) {
  const {
    control,
    register,
    formState: { errors },
  } = useFormContext<CvFormValues>()
  const experience = useFieldArray({ control, name: 'experience' })

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        Начните с последнего места работы. Нет опыта? Опишите стажировки,
        подработки, учебные проекты, волонтёрство.
      </InfoBanner>

      <RepeatableBlock
        label="Опыт работы"
        required
        error={errors.experience?.message ?? errors.experience?.root?.message}
        addLabel="Добавить место работы"
        onAdd={() => experience.append(emptyExperienceRow())}
      >
        {experience.fields.map((row, index) => {
          const rowErrors = errors.experience?.[index]
          return (
            <RowCard
              key={row.id}
              title={`Место работы ${index + 1}`}
              removeLabel="Удалить место работы"
              canRemove={experience.fields.length > 1}
              onRemove={() => experience.remove(index)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Организация"
                  required
                  error={rowErrors?.organization?.message}
                >
                  <Input
                    placeholder="Колл-центр X"
                    aria-label="Организация"
                    aria-invalid={!!rowErrors?.organization}
                    {...register(`experience.${index}.organization`)}
                  />
                </Field>
                <Field label="Должность" error={rowErrors?.position?.message}>
                  <Input
                    placeholder="Оператор"
                    aria-label="Должность"
                    aria-invalid={!!rowErrors?.position}
                    {...register(`experience.${index}.position`)}
                  />
                </Field>
                <Field label="Начало">
                  <Controller
                    control={control}
                    name={`experience.${index}.startDate`}
                    render={({ field }) => (
                      <DatePicker
                        className="w-full"
                        allowEmpty
                        ariaLabel="Начало работы"
                        value={field.value ?? ''}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </Field>
                <Field label="Окончание">
                  <Controller
                    control={control}
                    name={`experience.${index}.endDate`}
                    render={({ field }) => (
                      <DatePicker
                        className="w-full"
                        allowEmpty
                        ariaLabel="Окончание работы"
                        value={field.value ?? ''}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </Field>
                <Field
                  label="Достижения (с цифрами)"
                  className="sm:col-span-2"
                  error={rowErrors?.achievements?.message}
                >
                  <Textarea
                    rows={2}
                    placeholder="Оценка клиентов 4,8/5"
                    aria-label="Достижения"
                    aria-invalid={!!rowErrors?.achievements}
                    {...register(`experience.${index}.achievements`)}
                  />
                </Field>
                <Field
                  label="Причина ухода"
                  className="sm:col-span-2"
                  error={rowErrors?.leaveReason?.message}
                >
                  <Input
                    placeholder="Переезд"
                    aria-label="Причина ухода"
                    aria-invalid={!!rowErrors?.leaveReason}
                    {...register(`experience.${index}.leaveReason`)}
                  />
                </Field>
              </div>
            </RowCard>
          )
        })}
      </RepeatableBlock>
    </SectionCard>
  )
}
