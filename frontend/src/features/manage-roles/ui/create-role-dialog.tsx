import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Switch,
} from '@/shared/ui'
import { useCreateRole } from '@/entities/role'

// Транслитерация названия в машинный код, чтобы человек не придумывал его сам.
// Код правится вручную в том же поле — автоподстановка только предлагает.
const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}

const toCode = (name: string): string =>
  [...name.trim().toLowerCase()]
    .map((char) => TRANSLIT[char] ?? char)
    .join('')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32)

// Создание роли. Отдельным диалогом, а не формой в конце списка: список ролей
// читают часто, а заводят новую редко — постоянно висящая форма занимала место
// и отодвигала то, ради чего на страницу приходят.
//
// `onCreated` передаёт наверх id новой роли: сразу после создания её матрицу
// показывают открытой, иначе человек создал бы роль и не понял, что дальше.
export function CreateRoleDialog({
  onCreated,
}: {
  onCreated: (id: number) => void
}) {
  const { t } = useTranslation()
  const create = useCreateRole()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [codeTouched, setCodeTouched] = useState(false)
  // По умолчанию включено: КПД сдают почти все, и роль, заведённая не глядя,
  // должна вести себя как прежние.
  const [writesKpd, setWritesKpd] = useState(true)

  const effectiveCode = codeTouched ? code : toCode(name)

  // Единственный способ закрыть диалог. Отдельная функция, потому что закрытий
  // три — крестик, «Отмена» и успешное создание, — и черновик обязан исчезать
  // в каждом: вернувшись, человек ожидает пустую форму, а не позапрошлую
  // попытку с чужой ошибкой под полем.
  function close(): void {
    setName('')
    setCode('')
    setCodeTouched(false)
    setWritesKpd(true)
    create.reset()
    setOpen(false)
  }

  function onSubmit(event: FormEvent): void {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || !effectiveCode) return
    create.mutate(
      { name: trimmed, code: effectiveCode, writesKpd },
      {
        onSuccess: (role) => {
          close()
          onCreated(role.id)
        },
      },
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus />
          {t('roles.create.trigger')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('roles.create.title')}</DialogTitle>
          <DialogDescription>
            {t('roles.create.hint')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="role-name">{t('roles.create.name')}</Label>
            <Input
              id="role-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('roles.create.namePlaceholder')}
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="role-code">{t('roles.create.code')}</Label>
            <Input
              id="role-code"
              value={effectiveCode}
              onChange={(event) => {
                setCodeTouched(true)
                setCode(event.target.value)
              }}
              placeholder="buhgalter"
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground">
              {t('roles.create.codeHint')}
            </p>
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
            <div className="space-y-1">
              <Label htmlFor="role-kpd">{t('roles.create.writesKpd')}</Label>
              <p className="text-xs text-muted-foreground">
                {t('roles.create.writesKpdHint')}
              </p>
            </div>
            <Switch
              id="role-kpd"
              checked={writesKpd}
              onCheckedChange={setWritesKpd}
            />
          </div>

          {create.isError ? (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {create.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={close}
              disabled={create.isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={!name.trim() || !effectiveCode || create.isPending}
            >
              {create.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : null}
              {t('roles.create.submit')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
