import { useRef, useState } from 'react'
import { Controller, useFormContext } from 'react-hook-form'
import { Check, FileUp, X } from 'lucide-react'
import {
  CV_DOCUMENT_ACCEPT,
  CV_DOCUMENTS,
  MAX_CV_DOCUMENT_BYTES,
} from '@/entities/cv-application'
import { Button } from '@/shared/ui'
import type { CvFormValues } from '../model/schema'
import { FieldError, InfoBanner, SectionCard } from './form-controls'

const ACCEPTED = /^(application\/pdf|image\/)/

// One attachment slot: pick a PDF or a photo of the document, see what is
// attached, replace or remove it. Every slot is optional.
function DocumentSlot({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint: string | null
  value: File | undefined
  onChange: (file: File | undefined) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  const pick = (file: File): void => {
    setError(null)
    if (!ACCEPTED.test(file.type)) {
      setError('Прикрепите PDF или фотографию документа.')
      return
    }
    if (file.size > MAX_CV_DOCUMENT_BYTES) {
      setError('Файл больше 10 МБ.')
      return
    }
    onChange(file)
  }

  return (
    <div className="rounded-lg border border-input p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          {hint ? (
            <p className="text-xs text-muted-foreground">{hint}</p>
          ) : null}
        </div>
        {value ? (
          <div className="flex min-w-0 items-center gap-2">
            <Check className="size-4 shrink-0 text-emerald-500" />
            <span className="min-w-0 truncate text-xs text-muted-foreground">
              {value.name}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Убрать файл: ${label}`}
              onClick={() => onChange(undefined)}
            >
              <X />
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => inputRef.current?.click()}
          >
            <FileUp />
            Прикрепить
          </Button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={CV_DOCUMENT_ACCEPT}
        className="hidden"
        aria-label={`Прикрепить файл: ${label}`}
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Reset so picking the same file twice still fires a change.
          event.target.value = ''
          if (file) pick(file)
        }}
      />
      <FieldError message={error ?? undefined} />
    </div>
  )
}

export function SectionDocuments({ id, title }: { id: string; title: string }) {
  const { control } = useFormContext<CvFormValues>()

  return (
    <SectionCard id={id} title={title}>
      <InfoBanner>
        Справку о несудимости и справку из наркодиспансера можно получить через
        Тундук. Документы можно приложить и позже — они не обязательны для
        отправки анкеты.
      </InfoBanner>

      <Controller
        control={control}
        name="documents"
        render={({ field }) => (
          <div className="flex flex-col gap-2">
            {CV_DOCUMENTS.map((document) => (
              <DocumentSlot
                key={document.kind}
                label={document.label}
                hint={document.hint}
                value={field.value[document.kind]}
                onChange={(file) =>
                  field.onChange({ ...field.value, [document.kind]: file })
                }
              />
            ))}
          </div>
        )}
      />
    </SectionCard>
  )
}
