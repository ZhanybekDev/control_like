import { afterEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import type { RoomMembers } from '@/entities/chat'
import { SendTaskDialog } from './send-task-dialog'

const PEER = { id: 2, number: '3', name: 'Бухгалтерия' }

function members(peerMembers: RoomMembers['peer']['members']): RoomMembers {
  return {
    me: { cabinet: { id: 1, number: '1', name: 'Приёмная' }, members: [] },
    peer: { cabinet: PEER, members: peerMembers },
  }
}

const seated = members([
  {
    accountId: 11,
    userId: 7,
    name: 'Жумабеков Эрлан',
    position: 'Заместитель директора',
    hasAvatar: false,
    online: true,
  },
  // Без логина поручить некому — такого человека в списке быть не должно.
  { accountId: 12, userId: null, name: 'Без логина', position: null, hasAvatar: false, online: false },
])

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function stubApi(roomMembers: RoomMembers) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith(`/chat/rooms/${PEER.id}/members`)) return json(roomMembers)
    if (String(url).endsWith(`/chat/rooms/${PEER.id}/tasks`) && init?.method === 'POST') {
      return json({ id: 18 }, 201)
    }
    return json({ message: `unexpected ${String(url)}` }, 500)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderDialog(onSent = vi.fn()) {
  renderWithProviders(
    <ToastProvider>
      <SendTaskDialog open onOpenChange={() => {}} peer={PEER} onSent={onSent} />
    </ToastProvider>,
  )
  return onSent
}

describe('SendTaskDialog', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('should_offer_only_people_of_the_cabinet_who_have_a_login', async () => {
    stubApi(seated)
    const user = userEvent.setup()
    renderDialog()
    await user.click(await screen.findByRole('combobox', { name: 'Исполнитель' }))
    expect(await screen.findByRole('option', { name: /Жумабеков Эрлан/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /Без логина/ })).not.toBeInTheDocument()
  })

  it('should_send_the_trimmed_task_to_the_picked_assignee_without_empty_fields', async () => {
    const fetchMock = stubApi(seated)
    const user = userEvent.setup()
    const onSent = renderDialog()

    const submit = screen.getByRole('button', { name: 'Отправить задачу' })
    expect(submit).toBeDisabled()

    await user.click(await screen.findByRole('combobox', { name: 'Исполнитель' }))
    await user.click(await screen.findByRole('option', { name: /Жумабеков Эрлан/ }))
    await user.type(screen.getByRole('textbox', { name: 'Название' }), '  Сверить акты  ')
    expect(submit).toBeEnabled()
    await user.click(submit)

    await vi.waitFor(() => expect(onSent).toHaveBeenCalledWith(PEER))
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(post).toBeDefined()
    const body = JSON.parse(String(post?.[1]?.body)) as Record<string, unknown>
    expect(body).toMatchObject({ assigneeId: 7, title: 'Сверить акты' })
    expect(body.clientId).toMatch(/^[0-9a-f-]{36}$/)
    expect(body).not.toHaveProperty('deadline')
    expect(body).not.toHaveProperty('attachmentIds')
  })

  it('should_explain_that_an_empty_cabinet_has_nobody_to_assign', async () => {
    stubApi(members([]))
    renderDialog()
    expect(
      await screen.findByText('В этом кабинете пока никто не сидит — задачу некому поручить.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Исполнитель' })).toBeDisabled()
  })
})
