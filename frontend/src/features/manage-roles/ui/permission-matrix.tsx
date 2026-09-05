import { useMemo, useState } from 'react'
import { Loader2, ShieldCheck, TriangleAlert } from 'lucide-react'
import { Button, Label, Switch } from '@/shared/ui'
import { isMailingCode, type Permission } from '@/shared/model'
import {
  usePermissionCatalog,
  useSetRolePermissions,
  useSetRoleWritesKpd,
  type Role,
} from '@/entities/role'

// Отмеченные права хранятся множеством, а не массивом: проверка «стоит ли
// галочка» происходит на каждую ячейку при каждом рендере.
const toSet = (permissions: Permission[]): Set<Permission> =>
  new Set(permissions)

const sameSet = (a: Set<Permission>, b: Set<Permission>): boolean =>
  a.size === b.size && [...a].every((value) => b.has(value))

function Checkbox({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean
  disabled: boolean
  label: string
  onChange: (next: boolean) => void
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      className="size-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-40"
    />
  )
}

// Матрица «раздел × операция» для одной роли. Строка — раздел бэкенда, колонки —
// просмотр и изменение; особые операции идут отдельной группой, потому что
// «смотреть/менять» их не описывает (рассылка по контрактам — не редактирование
// реестра).
//
// Черновик галочек — локальное состояние, и при переключении роли он должен
// начинаться заново, иначе на чужой роли остались бы чужие галочки. Сброс
// сделан ключом в обёртке ниже, а не эффектом: React пересоздаёт компонент, и
// состояние уходит вместе с ним — без лишнего прохода рендера.
function RoleMatrix({ role }: { role: Role }) {
  const catalog = usePermissionCatalog()
  const save = useSetRolePermissions()

  const initial = useMemo(() => toSet(role.permissions), [role.permissions])
  const [selected, setSelected] = useState<Set<Permission>>(initial)

  const dirty = !sameSet(selected, initial)

  /**
   * Что уходит на сервер.
   *
   * У роли с полным доступом отмеченными приходят ВСЕ права — их синтезирует
   * сервер, в базе их нет. Отправить этот список обратно нельзя: сервер
   * ответит «отдельные права ей не выдаются». Отправляем только подписки —
   * единственное, что у такой роли настоящее.
   */
  function payload(): Permission[] {
    const codes = [...selected]
    return role.isSuperuser ? codes.filter(isMailingCode) : codes
  }

  function toggle(permission: Permission, checked: boolean): void {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) {
        next.add(permission)
        // Сервер отклонит «изменение» без «просмотра»: страница, на которую
        // нельзя зайти, не редактируется. Ставим парную галочку здесь, чтобы
        // человек не упирался в ошибку, которую всё равно исправлять ему.
        if (permission.endsWith('.manage')) {
          next.add(permission.replace(/\.manage$/, '.view'))
        }
      } else {
        next.delete(permission)
        if (permission.endsWith('.view')) {
          next.delete(permission.replace(/\.view$/, '.manage'))
        }
      }
      return next
    })
  }

  if (catalog.isLoading) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Загружаем каталог…
      </div>
    )
  }

  if (catalog.isError || !catalog.data) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-destructive">
        <TriangleAlert className="size-4" />
        Не удалось загрузить каталог. Обновите страницу.
      </div>
    )
  }

  const { sections, mailings } = catalog.data
  const extras = sections.filter((section) => section.extras.length > 0)

  return (
    <div className="space-y-6">
      <KpdToggle role={role} />

      {role.isSuperuser ? (
        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-4">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="space-y-1">
            <p className="text-sm font-medium">Полный доступ</p>
            <p className="text-sm text-muted-foreground">
              У этой роли есть всё, включая права, которые появятся в системе
              позже. Отдельные галочки ей не выдаются и не снимаются — иначе
              однажды не осталось бы никого, кто может вернуть доступ. А вот
              рассылки настраиваются: получать письмо или нет — выбор, а не
              возможность.
            </p>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="py-2 pr-4 font-medium">Раздел</th>
                <th className="w-24 py-2 text-center font-medium">Просмотр</th>
                <th className="w-24 py-2 text-center font-medium">Изменение</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((section) => (
                <tr key={section.code} className="border-b border-border/60">
                  <td className="py-3 pr-4 align-top">
                    <div className="font-medium">{section.name}</div>
                    <div className="mt-0.5 text-xs leading-snug text-muted-foreground">
                      {section.hint}
                    </div>
                  </td>
                  <td className="py-3 text-center align-top">
                    <Checkbox
                      label={`${section.name}: просмотр`}
                      checked={selected.has(`${section.code}.view`)}
                      disabled={save.isPending}
                      onChange={(next) => toggle(`${section.code}.view`, next)}
                    />
                  </td>
                  <td className="py-3 text-center align-top">
                    <Checkbox
                      label={`${section.name}: изменение`}
                      checked={selected.has(`${section.code}.manage`)}
                      disabled={save.isPending}
                      onChange={(next) => toggle(`${section.code}.manage`, next)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!role.isSuperuser && extras.length > 0 ? (
        <div className="space-y-3">
          <h4 className="text-sm font-medium">Особые права</h4>
          {extras.flatMap((section) =>
            section.extras.map((extra) => {
              const code = `${section.code}.${extra.code}`
              return (
                <label
                  key={code}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3"
                >
                  <span className="pt-0.5">
                    <Checkbox
                      label={`${section.name}: ${extra.name}`}
                      checked={selected.has(code)}
                      disabled={save.isPending}
                      onChange={(next) => toggle(code, next)}
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {section.name}: {extra.name}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                      {extra.hint}
                    </span>
                  </span>
                </label>
              )
            }),
          )}
        </div>
      ) : null}

      {mailings.length > 0 ? (
        <div className="space-y-3">
          <h4 className="text-sm font-medium">Рассылки</h4>
          {/* Отдельным блоком, а не строкой в матрице: это не доступ к разделу,
              а решение, кому приходят письма. Смешать их значило бы повторить
              то, из-за чего задача и появилась — сводка о договорах уходила по
              праву вести реестр, и отписать кадровика было нечем. */}
          <p className="text-xs leading-snug text-muted-foreground">
            Кому эта роль получает письма. Доступа к разделам галочки здесь не
            дают и не отбирают.
          </p>
          {mailings.map((mailing) => (
            <label
              key={mailing.code}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3"
            >
              <span className="pt-0.5">
                <Checkbox
                  label={mailing.name}
                  checked={selected.has(mailing.code)}
                  disabled={save.isPending}
                  onChange={(next) => toggle(mailing.code, next)}
                />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{mailing.name}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                  {mailing.hint}
                </span>
              </span>
            </label>
          ))}
        </div>
      ) : null}

      {save.isError ? (
        <p className="flex items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" />
          {save.error.message}
        </p>
      ) : null}

      <div className="flex items-center gap-3">
        <Button
          disabled={!dirty || save.isPending}
          onClick={() => save.mutate({ id: role.id, permissions: payload() })}
        >
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          {role.isSuperuser ? 'Сохранить рассылки' : 'Сохранить права'}
        </Button>
        {dirty ? (
          <Button
            variant="ghost"
            disabled={save.isPending}
            onClick={() => setSelected(initial)}
          >
            Отменить
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Сдают ли люди этой роли КПД.
 *
 * Сохраняется сразу по переключению, без кнопки: галочка одна, и подтверждать
 * её отдельным нажатием — лишний шаг. Права рядом сохраняются кнопкой потому,
 * что там набор, который правят пачкой.
 */
function KpdToggle({ role }: { role: Role }) {
  const save = useSetRoleWritesKpd()

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
      <div className="space-y-1">
        <Label htmlFor={`kpd-${role.id}`} className="text-sm font-medium">
          Сдают КПД
        </Label>
        <p className="text-sm text-muted-foreground">
          Выключите для тех, чей день не описывается отчётом, — водителей,
          охраны. Бот не спросит у них КПД, а в ленте их молчание не будет
          читаться как недоработка.
        </p>
        {save.isError ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {save.error.message}
          </p>
        ) : null}
      </div>
      <Switch
        id={`kpd-${role.id}`}
        checked={role.writesKpd}
        disabled={save.isPending}
        onCheckedChange={(next) =>
          save.mutate({ id: role.id, name: role.name, writesKpd: next })
        }
      />
    </div>
  )
}

export function PermissionMatrix({ role }: { role: Role }) {
  return <RoleMatrix key={role.id} role={role} />
}
