import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { hierarchyConflict, useSetParent, type OrgNode } from '@/entities/org'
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
import { forbiddenParentsFor } from '../model/forbidden-parents'
import { positionLabel } from '../model/position-label'

/** Значение «нет вышестоящей»: у `SearchableSelect` значения строковые. */
const NO_PARENT = ''

/**
 * Форма выбора — отдельным компонентом, и это не дробление ради дробления.
 *
 * Диалог переоткрывают на разных должностях, не размонтируя, и начальное
 * значение поля должно каждый раз браться заново. Сброс эффектом — это лишний
 * рендер поверх открытия; здесь вместо него `key` снаружи: React сам создаёт
 * форму заново, и «начальное значение» остаётся по-настоящему начальным.
 */
function ParentForm({
  position,
  nodes,
  onDone,
}: {
  position: OrgNode
  nodes: readonly OrgNode[]
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const setParent = useSetParent()
  const [selected, setSelected] = useState<string>(
    position.parentId === null ? NO_PARENT : String(position.parentId),
  )
  const [problem, setProblem] = useState<string | null>(null)

  const name = positionLabel(position)

  const options = useMemo<SearchableSelectOption[]>(() => {
    const blocked = forbiddenParentsFor(position.id, nodes)
    return [
      { value: NO_PARENT, label: t('changeParent.noParent') },
      ...nodes
        .filter((node) => !blocked.has(node.id))
        .map((node) => ({
          value: String(node.id),
          label: node.title,
          // Одинаковых должностей в разных подразделениях достаточно, чтобы
          // различать их подразделением и тем, кто на них стоит.
          hint: [
            node.pssiName,
            ...node.holders.map((holder) => holder.fullName ?? ''),
          ]
            .filter(Boolean)
            .join(' · '),
        })),
    ]
  }, [position.id, nodes, t])

  async function submit(): Promise<void> {
    setProblem(null)
    try {
      await setParent.mutateAsync({
        id: position.id,
        parentId: selected === NO_PARENT ? null : Number(selected),
      })
      toast({ title: t('changeParent.saved', { name }) })
      onDone()
    } catch (error) {
      // Круг — не «что-то пошло не так»: человек выбрал подчинённую должность,
      // и объяснить это нужно словами, а не кодом ответа.
      setProblem(
        hierarchyConflict(error)
          ? t('changeParent.cycle')
          : error instanceof Error
            ? error.message
            : t('changeParent.failed'),
      )
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('changeParent.title')}</DialogTitle>
        <DialogDescription>
          {t('changeParent.description', { name })}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="org-parent">{t('changeParent.field')}</Label>
        <SearchableSelect
          id="org-parent"
          value={selected}
          options={options}
          onChange={setSelected}
          placeholder={t('changeParent.placeholder')}
        />
        {problem === null ? null : (
          <p className="text-sm text-destructive">{problem}</p>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button onClick={() => void submit()} disabled={setParent.isPending}>
          {setParent.isPending ? <Loader2 className="animate-spin" /> : null}
          {setParent.isPending ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </>
  )
}

export function ChangeParentDialog({
  position,
  nodes,
  open,
  onOpenChange,
}: {
  /** Какой должности меняем вышестоящую; `null` — диалогу нечего показывать. */
  position: OrgNode | null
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
        {position === null ? null : (
          <ParentForm
            key={position.id}
            position={position}
            nodes={nodes}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
