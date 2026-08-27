import { useState } from 'react'
import { Loader2, RotateCcw, TriangleAlert } from 'lucide-react'
import { Badge, Button, Textarea } from '@/shared/ui'
import { useHasPermission } from '@/entities/session'
import {
  useMailingTemplates,
  useResetTemplate,
  useSaveTemplate,
  type MailingTemplate,
} from '@/entities/mailing'

/**
 * Текст одного системного письма.
 *
 * Черновик — состояние строки, а не всей вкладки: администратор правит одно
 * письмо за раз, и общее состояние на девять текстов означало бы, что «Отмена»
 * в одном откатывает соседние.
 */
function TextCard({ template }: { template: MailingTemplate }) {
  const canManage = useHasPermission('mailings.manage')
  const save = useSaveTemplate()
  const reset = useResetTemplate()
  const [draft, setDraft] = useState(template.body)

  const dirty = draft !== template.body
  const error = save.error?.message ?? reset.error?.message ?? null

  return (
    <li className="space-y-3 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{template.name}</span>
        {template.custom ? <Badge variant="outline">Изменён</Badge> : null}
      </div>
      <p className="text-xs leading-snug text-muted-foreground">
        {template.hint}
      </p>

      <Textarea
        aria-label={`Текст: ${template.name}`}
        rows={Math.min(10, template.body.split('\n').length + 2)}
        value={draft}
        disabled={!canManage || save.isPending}
        onChange={(event) => setDraft(event.target.value)}
      />

      {template.placeholders.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Подстановки — вставляются в текст как есть:
          </p>
          <ul className="space-y-1">
            {template.placeholders.map((placeholder) => (
              <li key={placeholder.token} className="text-xs">
                <code className="rounded bg-muted px-1 py-0.5">
                  {`{${placeholder.token}}`}
                </code>{' '}
                <span className="text-muted-foreground">{placeholder.hint}</span>
                {placeholder.required ? (
                  <span className="text-destructive"> · обязательна</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      ) : null}

      {canManage ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            disabled={!dirty || save.isPending}
            onClick={() => save.mutate({ code: template.code, body: draft })}
          >
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Сохранить
          </Button>
          {dirty ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDraft(template.body)}
            >
              Отмена
            </Button>
          ) : null}
          {template.custom ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={reset.isPending}
              onClick={() =>
                reset.mutate(template.code, {
                  onSuccess: () => setDraft(template.defaultBody),
                })
              }
            >
              <RotateCcw className="size-4" />
              Вернуть исходный
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

export function SystemTextsTab() {
  const templates = useMailingTemplates()

  if (templates.isLoading) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Загружаем тексты…
      </div>
    )
  }

  if (templates.isError) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-destructive">
        <TriangleAlert className="size-4 shrink-0" />
        {templates.error.message}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Что написано в письмах, которые система шлёт сама. Кому они приходят —
        галочками «Рассылки» на странице «Роли и доступы». Пустое поле возвращает
        исходный текст.
      </p>
      <ul className="space-y-3">
        {(templates.data ?? []).map((template) => (
          // Ключ по коду И признаку правки: после «Вернуть исходный» строка
          // пересоздаётся, и черновик в ней начинается с встроенного текста, а
          // не с того, что человек только что стёр.
          <TextCard
            key={`${template.code}:${String(template.custom)}`}
            template={template}
          />
        ))}
      </ul>
    </div>
  )
}
