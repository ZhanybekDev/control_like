import { Controller, useFormContext, useWatch } from 'react-hook-form'
import { CV_DISLIKES, CV_PRIORITY_ITEMS } from '@/entities/cv-application'
import type { CvFormValues } from '../model/schema'
import {
  CheckboxGroup,
  FieldError,
  InfoBanner,
  ScaleButtons,
  SectionCard,
} from './form-controls'

export function SectionPriorities({ id, title }: { id: string; title: string }) {
  const {
    control,
    formState: { errors },
  } = useFormContext<CvFormValues>()

  // Watched so the strips can grey out ranks already taken by another item —
  // the rule «каждую цифру можно использовать только один раз» is enforced in
  // the UI as well as in the schema, rather than only reported after submit.
  const priorities = useWatch({ control, name: 'priorities' })
  const takenRanks = new Set(
    priorities.flatMap((row) => (row.rank === null ? [] : [row.rank])),
  )

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        Расставьте приоритеты: 10 — самое важное для вас, 1 — наименее важное.
        Каждую цифру можно использовать только один раз.
      </InfoBanner>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-muted-foreground">
          Приоритеты (10 — самое важное, 1 — наименее важное)
          <span className="text-destructive">*</span>
        </span>
        <div className="flex flex-col divide-y divide-border/60">
          {CV_PRIORITY_ITEMS.map((item, index) => (
            <div key={item} className="flex flex-col gap-1.5 py-2.5">
              <span className="text-sm text-foreground">{item}</span>
              <Controller
                control={control}
                name={`priorities.${index}.rank`}
                render={({ field }) => (
                  <ScaleButtons
                    max={CV_PRIORITY_ITEMS.length}
                    value={field.value}
                    onChange={field.onChange}
                    ariaLabel={`Приоритет: ${item}`}
                    disabledValues={takenRanks}
                  />
                )}
              />
            </div>
          ))}
        </div>
        <FieldError
          message={
            errors.priorities?.message ?? errors.priorities?.root?.message
          }
        />
      </div>

      <Controller
        control={control}
        name="dislikes"
        render={({ field }) => (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-muted-foreground">
              6.1. Что вам не нравилось на предыдущей работе (или учёбе)?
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
              error={errors.dislikes?.selected?.message}
            />
          </div>
        )}
      />
    </SectionCard>
  )
}
