import type { OrgNode, OrgSecondment, ProjectedOrgNode } from '../model/types'

/** Negative IDs exist only in the view and never reach position mutation APIs. */
export function projectSecondments(
  nodes: readonly OrgNode[],
  secondments: readonly OrgSecondment[],
  labels: { group: string; unplaced: string },
  expanded?: ReadonlySet<number>,
): ProjectedOrgNode[] {
  const byAccount = new Map(secondments.map((row) => [row.holder.id, row]))
  const result: ProjectedOrgNode[] = nodes.map((node) => ({
    ...node,
    holder:
      node.holder === null
        ? null
        : {
            ...node.holder,
            pssiName:
              byAccount.get(node.holder.id)?.secondedTo ??
              node.holder.homePssiName ??
              node.holder.pssiName,
            secondedTo: byAccount.get(node.holder.id)?.secondedTo ?? null,
          },
  }))
  const physical = new Map(result.map((node) => [node.id, node]))
  const groups = new Map<string, OrgSecondment[]>()
  for (const row of secondments) {
    const group = groups.get(row.secondedTo) ?? []
    group.push(row)
    groups.set(row.secondedTo, group)
  }
  for (const rows of groups.values()) {
    const first = rows.reduce((a, b) => (a.holder.id < b.holder.id ? a : b))
    const parentId = first.targetPositionId
    // Account IDs are int32; multiplication by three stays within safe integers.
    const groupId = -(first.holder.id * 3 + 1)
    const parent = parentId === null ? undefined : physical.get(parentId)
    if (parentId !== null && parent === undefined) continue
    if (parent !== undefined) parent.childCount += 1
    if (expanded !== undefined && parentId !== null && !expanded.has(parentId))
      continue
    result.push({
      id: groupId,
      parentId,
      title: labels.group,
      pssiName: first.secondedTo,
      childCount: rows.length,
      holder: null,
      projection: 'secondment-group',
    })
    if (expanded !== undefined && !expanded.has(groupId)) continue
    for (const row of rows) {
      result.push({
        id: -(row.holder.id * 3 + 2),
        parentId: groupId,
        title: row.positionTitle ?? labels.unplaced,
        pssiName: row.secondedTo,
        childCount: 0,
        projection: 'secondment',
        metrics: row.metrics,
        holder: {
          ...row.holder,
          homePssiName: row.homePssiName,
          secondedTo: row.secondedTo,
        },
      })
    }
  }
  return result
}
