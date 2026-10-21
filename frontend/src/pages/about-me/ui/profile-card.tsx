import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil } from 'lucide-react'
import { Button, WhatsappLink } from '@/shared/ui'
import { ChangePasswordButton } from '@/features/change-password'
import { formatBirthDate, formatPinForDisplay } from '@/shared/lib'
import { isSeconded, type Account } from '@/entities/account'
import {
  EditMyProfileDialog,
  InstagramVisibilitySwitch,
} from '@/features/edit-my-profile'

const DASH = '—'

// One grid cell: label on top, value (static text or an input) below. Edit mode
// keeps the exact same grid — only the editable cells swap their text for an
// input, so the layout never shifts.
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-card px-6 py-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{children}</dd>
    </div>
  )
}

// The account profile shown on the main page. View and edit share one grid: the
// six safe personal fields become inputs in place; identity / role / status stay
// read-only. Photo is not editable here.
export function ProfileCard({
  account,
  roleLabel,
  joinedAtLabel,
}: {
  account: Account
  roleLabel: string
  joinedAtLabel: string
}) {
  const { t } = useTranslation()

  return (
    <>
      <dl className="grid grid-cols-1 gap-px bg-border/60 sm:grid-cols-2">
        <Field label={t('profile.fullName')}>{account.fullName || DASH}</Field>

        <Field label="Instagram">{`@${account.username}`}</Field>

        <Field label={t('profile.pssiName')}>{account.pssiName}</Field>

        <Field label={t('secondment.title')}>
          {isSeconded(account)
            ? `${account.secondedTo}${
                account.secondedUntil
                  ? t('secondment.untilSuffix', {
                      date: formatBirthDate(account.secondedUntil),
                    })
                  : t('secondment.noEndSuffix')
              }`
            : DASH}
        </Field>

        <Field label={t('profile.position')}>{account.position || DASH}</Field>

        <Field label={t('profile.pin')}>
          {account.pin ? formatPinForDisplay(account.pin) : DASH}
        </Field>

        <Field label={t('profile.birthDate')}>
          {account.birthDate ? formatBirthDate(account.birthDate) : DASH}
        </Field>

        <Field label="WhatsApp">
          <WhatsappLink phone={account.phone} />
        </Field>

        <Field label={t('profile.role')}>{roleLabel}</Field>
        <Field label={t('profile.joinedAt')}>{joinedAtLabel}</Field>
      </dl>

      {/* Сразу под полями и на виду: это решение о приватности, а не поле
          анкеты, и прятать его за кнопкой «Редактировать» значит прятать от
          человека то, что видят про него коллеги. */}
      <div className="border-t">
        <InstagramVisibilitySwitch account={account} />
      </div>

      <div className="flex justify-end gap-2 border-t px-6 py-4">
        <ChangePasswordButton />
        {/* Всё, что правится, живёт в одной форме — включая фото. Прежде
            ячейки превращались в поля на месте, а кнопки управления фото висели
            рядом с именем даже у того, кто просто смотрит свою карточку. */}
        <EditMyProfileDialog
          account={account}
          trigger={
            <Button size="sm" variant="outline">
              <Pencil />
              {t('profile.edit')}
            </Button>
          }
        />
      </div>
    </>
  )
}
