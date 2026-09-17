import { useMutation, useQueryClient } from '@tanstack/react-query'
import { accountKeys } from '@/entities/account'
import { orgApi } from '../api/org-api'
import { orgKeys } from './queries'
import type { CreatePositionPayload, NudgeResult, OrgNode } from './types'

/**
 * Любая правка структуры сбрасывает всё дерево, а не один узел.
 *
 * Перевешивание должности меняет `childCount` у прежней вышестоящей и у новой,
 * а их на экране может не быть вовсе; новая должность появляется в списке
 * кандидатов у всех остальных; удалённая пропадает отовсюду. Заодно
 * справочник — карточка сотрудника показывает то же поле должности.
 */
function useOrgInvalidation(): () => void {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: orgKeys.all })
    void qc.invalidateQueries({ queryKey: accountKeys.all })
  }
}

/** Смена вышестоящей должности. */
export function useSetParent() {
  const invalidate = useOrgInvalidation()
  return useMutation<OrgNode, Error, { id: number; parentId: number | null }>({
    mutationFn: ({ id, parentId }) => orgApi.setParent(id, parentId),
    onSuccess: invalidate,
  })
}

/** Вакантная должность — ради структуры: занятые появляются из карточек. */
export function useCreatePosition() {
  const invalidate = useOrgInvalidation()
  return useMutation<OrgNode, Error, CreatePositionPayload>({
    mutationFn: (payload) => orgApi.createPosition(payload),
    onSuccess: invalidate,
  })
}

/** Удаление пустой должности без подчинённых. */
export function useDeletePosition() {
  const invalidate = useOrgInvalidation()
  return useMutation<void, Error, number>({
    mutationFn: (id) => orgApi.deletePosition(id),
    onSuccess: invalidate,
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
    mutationFn: (accountId) => orgApi.nudge(accountId),
  })
}
