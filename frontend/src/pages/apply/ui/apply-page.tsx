import { SubmitCvForm } from '@/features/submit-cv'
import { useTranslation } from 'react-i18next'

// The public candidate questionnaire. Outside the app shell and open to anyone
// with the link — a candidate has no account and never signs in.
//
// Unlike /register, a logged-in visitor is NOT redirected away: an admin opening
// the link to check what candidates see is a normal thing to do.
export function ApplyPage() {
  const { t } = useTranslation()
  return (
    <div className="min-h-screen bg-background px-4 py-6 sm:px-6">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        <header className="flex items-center gap-3 pt-2">
          <img src="/logo.png" alt="SSI" className="size-12 object-contain" />
          <div>
            <h1 className="text-xl font-semibold">{t('apply.anketaKandidata')}</h1>
            <p className="text-sm text-muted-foreground">
              {t('apply.zapolniteVseRazdelyEto')}
            </p>
          </div>
        </header>
        <SubmitCvForm />
      </div>
    </div>
  )
}
