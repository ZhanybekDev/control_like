import { useState, type FormEvent } from 'react'
import { Loader2, Plus, Trash2, TriangleAlert, Users } from 'lucide-react'
import { Badge, Button, Input } from '@/shared/ui'
import { cn } from '@/shared/lib'
import {
  useCreateRole,
  useDeleteRole,
  type Role,
} from '@/entities/role'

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

export function RolesList({
  roles,
  selectedId,
  onSelect,
}: {
  roles: Role[]
  selectedId: number | null
  onSelect: (id: number) => void
}) {
  const create = useCreateRole()
  const remove = useDeleteRole()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [codeTouched, setCodeTouched] = useState(false)

  const effectiveCode = codeTouched ? code : toCode(name)

  function onCreate(event: FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || !effectiveCode) return
    create.mutate(
      { name: trimmed, code: effectiveCode },
      {
        onSuccess: (role) => {
          setName('')
          setCode('')
          setCodeTouched(false)
          onSelect(role.id)
        },
      },
    )
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {roles.map((role) => (
          <li key={role.id}>
            <div
              className={cn(
                'flex items-center gap-3 rounded-lg border p-3 transition-colors',
                role.id === selectedId
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:bg-muted/50',
              )}
            >
              <button
                type="button"
                onClick={() => onSelect(role.id)}
                className="min-w-0 flex-1 cursor-pointer text-left"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{role.name}</span>
                  {role.isSystem ? (
                    <Badge variant="secondary">системная</Badge>
                  ) : null}
                  {role.isDefault ? (
                    <Badge variant="outline">по умолчанию</Badge>
                  ) : null}
                </span>
                <span className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="font-mono">{role.code}</span>
                  <span className="flex items-center gap-1">
                    <Users className="size-3" />
                    {role.memberCount}
                  </span>
                </span>
              </button>
              {/* Системную роль и роль с людьми сервер удалить не даст —
                  не показываем кнопку, чтобы не звать на заведомый отказ. */}
              {!role.isSystem && role.memberCount === 0 ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Удалить роль ${role.name}`}
                  disabled={remove.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Удалить роль «${role.name}»? Действие необратимо.`,
                      )
                    ) {
                      remove.mutate(role.id)
                    }
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      {remove.isError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {remove.error.message}
        </p>
      ) : null}

      <form onSubmit={onCreate} className="space-y-2 border-t border-border pt-4">
        <h3 className="text-sm font-medium">Новая роль</h3>
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Название, например «Бухгалтер»"
        />
        <Input
          value={effectiveCode}
          onChange={(event) => {
            setCodeTouched(true)
            setCode(event.target.value)
          }}
          placeholder="Код латиницей"
          className="font-mono"
        />
        <p className="text-xs text-muted-foreground">
          Код не меняется после создания: на него ссылаются логины сотрудников.
        </p>
        {create.isError ? (
          <p className="flex items-center gap-2 text-sm text-destructive">
            <TriangleAlert className="size-4 shrink-0" />
            {create.error.message}
          </p>
        ) : null}
        <Button
          type="submit"
          disabled={!name.trim() || !effectiveCode || create.isPending}
          className="w-full"
        >
          {create.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          Создать роль
        </Button>
      </form>
    </div>
  )
}
