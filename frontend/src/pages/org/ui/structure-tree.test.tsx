import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders, sessionFixture } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import type { OrgNode, OrgSecondment } from '@/entities/org'
import { StructureTree } from './structure-tree'

const nodes: OrgNode[] = [
  {
    id: 2,
    parentId: null,
    title: 'Принимающий',
    pssiName: 'ЦА',
    childCount: 0,
    holder: null,
  },
]
const guest: OrgSecondment = {
  sourcePositionId: 1,
  targetPositionId: 2,
  positionTitle: 'Исполнитель',
  homePssiName: 'Район',
  secondedTo: 'ЦА',
  holder: {
    id: 10,
    fullName: 'Сотрудник',
    username: null,
    pssiName: 'ЦА',
    roleName: null,
    hasAvatar: false,
    isActive: true,
    updatedAt: '',
  },
  metrics: null,
}
const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
describe('StructureTree secondments', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('keeps physical editing available, while temporary groups and people are read-only', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).endsWith('/auth/me'))
          return json(sessionFixture({ permissions: ['org.manage'] }))
        if (String(url).includes('/org/secondments')) return json([guest])
        return json([])
      }),
    )
    renderWithProviders(
      <ToastProvider>
        <StructureTree nodes={nodes} />
      </ToastProvider>,
    )
    await user.click(
      await screen.findByRole('button', { name: 'Действия: Принимающий' }),
    )
    expect(
      await screen.findByRole('menuitem', { name: 'Удалить должность' }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(
      within(
        screen.getByRole('treeitem', { name: 'Принимающий' }),
      ).getByText('Вакантно'),
    )
    await user.click(await screen.findByText('Временное место работы'))
    const mirror = screen.getByRole('treeitem', {
      name: 'Исполнитель',
    })
    expect(
      within(mirror).getByText('Прикомандирован из: Район'),
    ).toBeInTheDocument()
    expect(
      within(mirror).queryByRole('button', { name: /Действия/ }),
    ).not.toBeInTheDocument()
    const group = screen.getByRole('treeitem', {
      name: 'Прикомандированные',
    })
    expect(
      within(group).queryByRole('button', { name: /Действия/ }),
    ).not.toBeInTheDocument()
    expect(within(group).queryByText('Вакантно')).not.toBeInTheDocument()
  })
})
