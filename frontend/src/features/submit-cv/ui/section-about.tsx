import { useFormContext } from 'react-hook-form'
import { MAX_LONG_TEXT_LENGTH, type CvFormValues } from '../model/schema'
import {
  CharacterCounter,
  CheckboxRow,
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
          aria-invalid={!!errors.aboutMe}
          className="min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30"
          {...register('aboutMe')}
        />
        <CharacterCounter
          value={watch('aboutMe')}
          limit={MAX_LONG_TEXT_LENGTH}
        />
        <FieldError message={errors.aboutMe?.message} />
        <p className="text-sm text-muted-foreground">
          Хобби, сильные и слабые стороны, кто для вас пример и почему — или
          что-то своё.
        </p>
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
