import type { OrgNode } from '@/entities/org'

/**
 * Под кого нельзя подвесить эту должность.
 *
 * Она сама и всё, что под ней: иначе связь замкнёт кольцо. Это удобство, а не
 * защита — решает сервер, он же и отвечает 409. Но показать в списке вариант,
 * который заведомо будет отвергнут, значит соврать человеку дважды: сначала
 * предложить, потом отказать.
 */
export function forbiddenParentsFor(
  positionId: number,
  nodes: readonly OrgNode[],
): Set<number> {
  const childrenOf = new Map<number, number[]>()
  for (const node of nodes) {
    if (node.parentId === null) continue
    const siblings = childrenOf.get(node.parentId)
    if (siblings === undefined) childrenOf.set(node.parentId, [node.id])
    else siblings.push(node.id)
  }

  const blocked = new Set<number>([positionId])
  const queue = [positionId]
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
