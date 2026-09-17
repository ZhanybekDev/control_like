import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { ConfigOptionSelect } from '@/entities/config-option'
import {
  hierarchyConflict,
  useCreatePosition,
  type OrgNode,
} from '@/entities/org'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
  SearchableSelect,
  useToast,
  type SearchableSelectOption,
} from '@/shared/ui'
import { positionLabel } from '../model/position-label'

/** Значение «корень»: у `SearchableSelect` значения строковые. */
const NO_PARENT = ''

/** Форма новой должности: подразделение, название, вышестоящая. */
function PositionForm({
  nodes,
  onDone,
}: {
  nodes: readonly OrgNode[]
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const create = useCreatePosition()
  const [pssiName, setPssiName] = useState('')
  const [title, setTitle] = useState('')
  const [parent, setParent] = useState<string>(NO_PARENT)
  const [problem, setProblem] = useState<string | null>(null)

  const parents = useMemo<SearchableSelectOption[]>(
    () => [
      { value: NO_PARENT, label: t('changeParent.noParent') },
      ...nodes.map((node) => ({
        value: String(node.id),
        label: node.title,
        hint: [
          node.pssiName,
          ...node.holders.map((holder) => holder.fullName ?? ''),
        ]
          .filter(Boolean)
          .join(' · '),
      })),
    ],
    [nodes, t],
  )

  const ready = pssiName !== '' && title !== ''

  async function submit(): Promise<void> {
    setProblem(null)
    try {
      const created = await create.mutateAsync({
        title,
        pssiName,
        parentId: parent === NO_PARENT ? null : Number(parent),
      })
      toast({ title: t('addPosition.saved', { name: positionLabel(created) }) })
      onDone()
    } catch (error) {
      // Такая должность уже есть — это не сбой, а ответ: заводить второй раз
      // нечего, её надо найти в дереве.
      setProblem(
        hierarchyConflict(error)
          ? t('addPosition.exists')
          : error instanceof Error
            ? error.message
            : t('addPosition.failed'),
      )
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('addPosition.title')}</DialogTitle>
        <DialogDescription>{t('addPosition.description')}</DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="org-new-unit">{t('org.subdivision')}</Label>
          {/* Те же списки, что в карточке сотрудника: должность узла и
              должность в карточке обязаны совпадать буква в букву, иначе
              человек окажется на соседней, а не на этой. */}
          <ConfigOptionSelect
            id="org-new-unit"
            category="subdivision"
            value={pssiName}
            onChange={setPssiName}
            ariaLabel={t('org.subdivision')}
            placeholder={t('addPosition.unitPlaceholder')}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="org-new-title">{t('org.position')}</Label>
          <ConfigOptionSelect
            id="org-new-title"
            category="position"
            value={title}
            onChange={setTitle}
            ariaLabel={t('org.position')}
            placeholder={t('addPosition.titlePlaceholder')}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="org-new-parent">{t('changeParent.field')}</Label>
          <SearchableSelect
            id="org-new-parent"
            value={parent}
            options={parents}
            onChange={setParent}
            placeholder={t('changeParent.placeholder')}
          />
        </div>
        {problem === null ? null : (
          <p className="text-sm text-destructive">{problem}</p>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button
          onClick={() => void submit()}
          disabled={!ready || create.isPending}
        >
          {create.isPending ? <Loader2 className="animate-spin" /> : null}
          {create.isPending ? t('common.adding') : t('common.add')}
        </Button>
      </div>
    </>
  )
}

/**
 * Новая должность — вакантная, ради структуры.
 *
 * Занятые должности заводить не нужно: они появляются сами, как только
 * кому-то проставили должность в карточке. Диалог — для мест, на которых пока
 * никого: «Начальник ПССИ», под которого уже надо подвесить специалистов.
 */
export function AddPositionDialog({
  nodes,
  open,
  onOpenChange,
}: {
  /** Все загруженные узлы — кандидаты в вышестоящие. */
  nodes: readonly OrgNode[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // Закрытый диалог размонтирует содержимое, поэтому каждое открытие начинается
  // с пустых полей само — сбрасывать их отдельно не нужно.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <PositionForm nodes={nodes} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}
