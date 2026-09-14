import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { managerCycle, useSetManager, type OrgNode } from '@/entities/org'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
  SearchableSelect,
  useReturnFocus,
  useToast,
  type SearchableSelectOption,
} from '@/shared/ui'

/** Значение «нет руководителя»: у `SearchableSelect` значения строковые. */
const NO_MANAGER = ''

/**
 * Кого нельзя назначить руководителем этого человека.
 *
 * Сам он и всё, что под ним: иначе связь замкнёт кольцо. Это удобство, а не
 * защита — решает сервер, он же и отвечает 409. Но показать в списке вариант,
 * который заведомо будет отвергнут, значит соврать человеку дважды: сначала
 * предложить, потом отказать.
 */
function forbiddenFor(
  employeeId: number,
  nodes: readonly OrgNode[],
): Set<number> {
  const childrenOf = new Map<number, number[]>()
  for (const node of nodes) {
    if (node.managerId === null) continue
    const siblings = childrenOf.get(node.managerId)
    if (siblings === undefined) childrenOf.set(node.managerId, [node.id])
    else siblings.push(node.id)
  }

  const blocked = new Set<number>([employeeId])
  const queue = [employeeId]
  while (queue.length > 0) {
    const current = queue.pop()!
    for (const child of childrenOf.get(current) ?? []) {
      // Защита от испорченных данных: по кольцу обход иначе не кончился бы.
      if (blocked.has(child)) continue
      blocked.add(child)
      queue.push(child)
    }
  }
  return blocked
}

/**
 * Форма выбора — отдельным компонентом, и это не дробление ради дробления.
 *
 * Диалог переоткрывают на разных людях, не размонтируя, и начальное значение
 * поля должно каждый раз браться заново. Сброс эффектом — это лишний рендер
 * поверх открытия; здесь вместо него `key` снаружи: React сам создаёт форму
 * заново, и «начальное значение» остаётся по-настоящему начальным.
 */
function ManagerForm({
  employee,
  nodes,
  onDone,
}: {
  employee: OrgNode
  nodes: readonly OrgNode[]
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const setManager = useSetManager()
  const [selected, setSelected] = useState<string>(
    employee.managerId === null ? NO_MANAGER : String(employee.managerId),
  )
  const [problem, setProblem] = useState<string | null>(null)

  const name = employee.fullName ?? employee.username ?? `#${employee.id}`

  const options = useMemo<SearchableSelectOption[]>(() => {
    const blocked = forbiddenFor(employee.id, nodes)
    return [
      { value: NO_MANAGER, label: t('changeManager.noManager') },
      ...nodes
        .filter((node) => !blocked.has(node.id))
        .map((node) => ({
          value: String(node.id),
          label: node.fullName ?? node.username ?? `#${node.id}`,
          // Однофамильцев в справочнике достаточно, чтобы различать их
          // должностью и подразделением, а не порядковым номером.
          hint: [node.position, node.pssiName].filter(Boolean).join(' · '),
        })),
    ]
  }, [employee.id, nodes, t])

  async function submit(): Promise<void> {
    setProblem(null)
    try {
      await setManager.mutateAsync({
        id: employee.id,
        managerId: selected === NO_MANAGER ? null : Number(selected),
      })
      toast({ title: t('changeManager.saved', { name }) })
      onDone()
    } catch (error) {
      // Цикл — не «что-то пошло не так»: человек выбрал своего же подчинённого,
      // и объяснить это нужно словами, а не кодом ответа.
      setProblem(
        managerCycle(error)
          ? t('changeManager.cycle')
          : error instanceof Error
            ? error.message
            : t('changeManager.failed'),
      )
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('changeManager.title')}</DialogTitle>
        <DialogDescription>
          {t('changeManager.description', { name })}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="org-manager">{t('changeManager.field')}</Label>
        <SearchableSelect
          id="org-manager"
          value={selected}
          options={options}
          onChange={setSelected}
          placeholder={t('changeManager.placeholder')}
        />
        {problem === null ? null : (
          <p className="text-sm text-destructive">{problem}</p>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button onClick={() => void submit()} disabled={setManager.isPending}>
          {setManager.isPending ? <Loader2 className="animate-spin" /> : null}
          {setManager.isPending ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </>
  )
}

export function ChangeManagerDialog({
  employee,
  nodes,
  open,
  onOpenChange,
}: {
  /** Кому меняем руководителя; `null` — диалогу нечего показывать. */
  employee: OrgNode | null
  /** Все загруженные узлы — из них собирается список кандидатов. */
  nodes: readonly OrgNode[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // Диалог открывает пункт меню, который тут же размонтируется, — Radix вернёт
  // фокус в пустоту. Возвращаем его на кнопку действий той же карточки.
  const returnFocus = useReturnFocus()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent {...returnFocus}>
        {employee === null ? null : (
          <ManagerForm
            key={employee.id}
            employee={employee}
            nodes={nodes}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
