import { useMutation, useQueryClient } from '@tanstack/react-query'
import { accountKeys } from '@/entities/account'
import { orgApi } from '../api/org-api'
import { orgKeys } from './queries'
import type { NudgeResult, OrgNode } from './types'

/**
 * Смена руководителя.
 *
 * Инвалидируется всё дерево, а не один узел: перевешивание человека меняет
 * `childCount` у прежнего начальника и у нового, а их на экране может не быть
 * вовсе. Заодно справочник — карточка сотрудника показывает то же поле.
 */
export function useSetManager() {
  const qc = useQueryClient()
  return useMutation<OrgNode, Error, { id: number; managerId: number | null }>({
    mutationFn: ({ id, managerId }) => orgApi.setManager(id, managerId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgKeys.all })
      void qc.invalidateQueries({ queryKey: accountKeys.all })
    },
  })
}

/**
 * Оповестить руководителя в Telegram.
 *
 * Кэш не трогает намеренно: отправленное сообщение ничего не меняет в дереве и
 * в метриках. Пауза до следующего раза живёт в ответе, и её держит у себя тот,
 * кто нажимал, — перезагружать ради неё весь экран незачем.
 */
export function useNudgeManager() {
  return useMutation<NudgeResult, Error, number>({
    mutationFn: (id) => orgApi.nudge(id),
  })
}
