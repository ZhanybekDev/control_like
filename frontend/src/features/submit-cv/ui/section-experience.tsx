import { useFieldArray, useFormContext } from 'react-hook-form'
import { Plus, Trash2 } from 'lucide-react'
import { Button, Input } from '@/shared/ui'
import { emptyExperienceRow, type CvFormValues } from '../model/schema'
import {
  FieldError,
  InfoBanner,
  SectionCard,
  TableHeaderRow,
  TableScroll,
} from './form-controls'

const EXPERIENCE_COLUMNS = [
  { label: 'Организация', required: true, width: 'w-44 shrink-0' },
  { label: 'Начало', width: 'w-36 shrink-0' },
  { label: 'Окончание', width: 'w-36 shrink-0' },
  { label: 'Должность', width: 'w-36 shrink-0' },
  { label: 'Достижения (с цифрами)', width: 'w-48 shrink-0' },
  { label: 'Причина ухода', width: 'flex-1' },
] as const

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

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-muted-foreground">
          Опыт работы<span className="text-destructive">*</span>
        </span>
        <TableScroll>
          <TableHeaderRow columns={EXPERIENCE_COLUMNS} />
          {experience.fields.map((row, index) => {
            const rowErrors = errors.experience?.[index]
            return (
              <div
                key={row.id}
                className="flex gap-2 border-b border-border/60 py-2"
              >
                <div className="w-44 shrink-0">
                  <Input
                    placeholder="Колл-центр X"
                    aria-label="Организация"
                    aria-invalid={!!rowErrors?.organization}
                    {...register(`experience.${index}.organization`)}
                  />
                  <FieldError message={rowErrors?.organization?.message} />
                </div>
                <Input
                  type="date"
                  className="w-36 shrink-0"
                  aria-label="Начало работы"
                  {...register(`experience.${index}.startDate`)}
                />
                <Input
                  type="date"
                  className="w-36 shrink-0"
                  aria-label="Окончание работы"
                  {...register(`experience.${index}.endDate`)}
                />
                <Input
                  className="w-36 shrink-0"
                  placeholder="Оператор"
                  aria-label="Должность"
                  {...register(`experience.${index}.position`)}
                />
                <Input
                  className="w-48 shrink-0"
                  placeholder="Оценка клиентов 4,8/5"
                  aria-label="Достижения"
                  {...register(`experience.${index}.achievements`)}
                />
                <Input
                  className="flex-1"
                  placeholder="Переезд"
                  aria-label="Причина ухода"
                  {...register(`experience.${index}.leaveReason`)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Удалить место работы"
                  disabled={experience.fields.length === 1}
                  onClick={() => experience.remove(index)}
                >
                  <Trash2 />
                </Button>
              </div>
            )
          })}
        </TableScroll>
        <FieldError
          message={errors.experience?.message ?? errors.experience?.root?.message}
        />
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => experience.append(emptyExperienceRow())}
          >
            <Plus />
            Добавить запись
          </Button>
        </div>
      </div>
    </SectionCard>
  )
}
