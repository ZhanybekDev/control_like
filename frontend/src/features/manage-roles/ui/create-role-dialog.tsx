import { useState, type FormEvent } from 'react'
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
          Создать роль
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Новая роль</DialogTitle>
          <DialogDescription>
            Права выдаются галочками после создания — новая роль появляется без
            единого права.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="role-name">Название</Label>
            <Input
              id="role-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Например, «Бухгалтер»"
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="role-code">Код латиницей</Label>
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
              Подставляется из названия. После создания не меняется: на код
              ссылаются логины сотрудников.
            </p>
          </div>

          <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
            <div className="space-y-1">
              <Label htmlFor="role-kpd">Сдают КПД</Label>
              <p className="text-xs text-muted-foreground">
                Выключите для тех, чей день не описывается отчётом, — водителей,
                охраны. Бот не станет спрашивать у них КПД, а в ленте их
                молчание не будет читаться как недоработка.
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
              Отмена
            </Button>
            <Button
              type="submit"
              disabled={!name.trim() || !effectiveCode || create.isPending}
            >
              {create.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : null}
              Создать роль
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
