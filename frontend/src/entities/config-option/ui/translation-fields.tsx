import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Input, Label } from '@/shared/ui'

/**
 * Название на русском и на кыргызском — для показа на выбранном языке сайта.
 * Исходное значение не меняется (его хранят карточки), поэтому оба поля
 * необязательные: пустое — показывается исходное название.
 */
export function TranslationFields({
  labelRu,
  labelKy,
  onLabelRuChange,
  onLabelKyChange,
  disabled,
}: {
  labelRu: string
  labelKy: string
  onLabelRuChange: (value: string) => void
  onLabelKyChange: (value: string) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const ruId = useId()
  const kyId = useId()
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm text-muted-foreground">{t('translation.hint')}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={ruId}>{t('translation.labelRu')}</Label>
          <Input
            id={ruId}
            value={labelRu}
            onChange={(event) => onLabelRuChange(event.target.value)}
            maxLength={255}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={kyId}>{t('translation.labelKy')}</Label>
          <Input
            id={kyId}
            value={labelKy}
            onChange={(event) => onLabelKyChange(event.target.value)}
            maxLength={255}
            disabled={disabled}
          />
        </div>
      </div>
    </fieldset>
  )
}
