import type { OrgNode } from '@/entities/org'

/**
 * Как должность зовут в сообщениях: «Начальник ПССИ (ПССИ Нарын)».
 *
 * Одно название без подразделения читалось бы двусмысленно: «Специалист» есть
 * в каждом ПССИ, и сообщение «Удалена должность Специалист» ничего не сказало
 * бы о том, где именно.
 */
export function positionLabel(node: Pick<OrgNode, 'title' | 'pssiName'>): string {
  return `${node.title} (${node.pssiName})`
}
