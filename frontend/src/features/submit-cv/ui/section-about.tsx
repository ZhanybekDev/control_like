import { useFormContext } from 'react-hook-form'
import { Input } from '@/shared/ui'
import type { CvFormValues } from '../model/schema'
import {
  CharacterCounter,
  CheckboxRow,
  Field,
  FieldError,
  SectionCard,
} from './form-controls'

export function SectionAbout({ id, title }: { id: string; title: string }) {
  const {
    register,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<CvFormValues>()

  const consent = watch('consent')

  return (
    <SectionCard id={id} title={title}>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="aboutMe"
          className="text-sm font-medium text-muted-foreground"
        >
          Что мы должны знать о вас, чтобы принять правильное решение?
        </label>
        <textarea
          id="aboutMe"
          rows={3}
          className="min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
          {...register('aboutMe')}
        />
        <CharacterCounter value={watch('aboutMe')} />
        <p className="text-sm text-muted-foreground">
          Хобби, сильные и слабые стороны, кто для вас пример и почему — или
          что-то своё.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          id="minSalary"
          label="Минимальная зарплата"
          error={errors.minSalary?.message}
        >
          <Input
            id="minSalary"
            inputMode="numeric"
            aria-invalid={!!errors.minSalary}
            {...register('minSalary')}
          />
        </Field>
        <Field
          id="desiredSalary"
          label="Желаемая зарплата"
          error={errors.desiredSalary?.message}
        >
          <Input
            id="desiredSalary"
            inputMode="numeric"
            aria-invalid={!!errors.desiredSalary}
            {...register('desiredSalary')}
          />
        </Field>
        <Field id="availableFrom" label="Готов(а) выйти с">
          <Input id="availableFrom" type="date" {...register('availableFrom')} />
        </Field>
      </div>

      <div className="flex flex-col gap-1.5">
        <CheckboxRow
          label="Подтверждаю согласие на проверку предоставленных данных."
          checked={consent === true}
          onChange={(checked) =>
            setValue('consent', checked as true, { shouldValidate: true })
          }
        />
        <FieldError message={errors.consent?.message} />
      </div>
    </SectionCard>
  )
}
