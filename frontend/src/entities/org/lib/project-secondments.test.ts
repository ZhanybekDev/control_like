import { describe, expect, it } from 'vitest'
import { projectSecondments } from './project-secondments'
import type { OrgNode, OrgSecondment } from '../model/types'

const labels = { group: 'Incoming', unplaced: 'Unplaced' }
const guest: OrgSecondment = {
  sourcePositionId: 1,
  targetPositionId: 2,
  positionTitle: 'Specialist',
  homePssiName: 'Home',
  secondedTo: 'Host',
  holder: {
    id: 10,
    fullName: 'Person',
    username: null,
    pssiName: 'Host',
    isActive: true,
    hasAvatar: false,
    updatedAt: '',
    roleName: null,
  },
  metrics: { done: 1, total: 2 },
}
const nodes: OrgNode[] = [
  {
    id: 1,
    parentId: null,
    title: 'Home',
    pssiName: 'Home',
    childCount: 0,
    holder: { ...guest.holder, homePssiName: 'Home' },
  },
  {
    id: 2,
    parentId: null,
    title: 'Host',
    pssiName: 'Host',
    childCount: 0,
    holder: null,
  },
]
describe('temporary secondment projection', () => {
  it('keeps the real position, mirrors only the person, and leaves input untouched', () => {
    const rows = projectSecondments(nodes, [guest], labels)
    expect(rows[0]).toMatchObject({
      id: 1,
      parentId: null,
      holder: { secondedTo: 'Host' },
    })
    expect(rows.find((r) => r.projection === 'secondment')).toMatchObject({
      parentId: -31,
      childCount: 0,
      metrics: { total: 2 },
      holder: { id: 10, homePssiName: 'Home' },
    })
    expect(rows.find((r) => r.projection === 'secondment-group')).toMatchObject(
      { id: -31, parentId: 2, childCount: 1 },
    )
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length)
    expect(nodes[1].childCount).toBe(0)
    expect(nodes[0].holder).not.toHaveProperty('secondedTo')
  })
  it('adds a lazy expander at a host leaf, and never promotes unloaded groups to roots', () => {
    expect(
      projectSecondments(nodes, [guest], labels, new Set()).map((r) => r.id),
    ).toEqual([1, 2])
    expect(
      projectSecondments(nodes, [guest], labels, new Set())[1].childCount,
    ).toBe(1)
    expect(
      projectSecondments(nodes, [guest], labels, new Set([2])).map((r) => r.id),
    ).toEqual([1, 2, -31])
    expect(
      projectSecondments(nodes, [guest], labels, new Set([2, -31])),
    ).toHaveLength(4)
    expect(
      projectSecondments([nodes[0]], [guest], labels, new Set([2, -31])),
    ).toHaveLength(1)
  })
  it('shows an explicitly separate receiving-unit root when no single host position exists', () => {
    const rows = projectSecondments(
      [],
      [{ ...guest, targetPositionId: null, positionTitle: null }],
      labels,
    )
    expect(rows[0]).toMatchObject({
      parentId: null,
      pssiName: 'Host',
      projection: 'secondment-group',
    })
    expect(rows[1].title).toBe('Unplaced')
  })
  it('clears the current command in a historical period and supports maximum int32 account IDs', () => {
    expect(projectSecondments(nodes, [], labels)[0].holder).toMatchObject({
      pssiName: 'Home',
      secondedTo: null,
    })
    const rows = projectSecondments(
      nodes,
      [{ ...guest, holder: { ...guest.holder, id: 2147483647 } }],
      labels,
    )
    expect(rows.every((r) => Number.isSafeInteger(r.id))).toBe(true)
  })
})
