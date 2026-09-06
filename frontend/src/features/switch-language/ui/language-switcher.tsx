import { Languages } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui'
import { cn } from '@/shared/lib'
import { LANGUAGES, LANGUAGE_LABELS } from '@/shared/i18n'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '../model/use-language'

/**
 * Переключатель языка в шапке.
 *
 * Меню, а не пара кнопок: языков два сегодня, но подпись каждого — слово на
 * себе самом («Кыргызча»), и в строку они займут место, которого в шапке нет.
 */
export function LanguageSwitcher() {
  const { t } = useTranslation()
  const { language, setLanguage } = useLanguage()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:bg-muted data-[state=open]:text-foreground"
        aria-label={t('nav.language')}
      >
        <Languages className="size-4" />
        <span className="uppercase">{language}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {LANGUAGES.map((code) => (
          <DropdownMenuItem
            key={code}
            onSelect={() => setLanguage(code)}
            className={cn(code === language && 'bg-accent text-accent-foreground')}
          >
            {LANGUAGE_LABELS[code]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
