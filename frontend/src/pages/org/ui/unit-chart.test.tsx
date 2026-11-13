import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { ToastProvider } from '@/shared/ui'
import { UnitChart } from './unit-chart'

const access = vi.hoisted(() => ({ rights: new Set<string>() }))
vi.mock('@/entities/session', () => ({
  useHasPermission: (right: string) => access.rights.has(right),
}))

const UNITS = [
  { id: 1, name: 'Директор', kind: 'leadership', positions: [], subdivisions: [], parentId: null, sortOrder: 0, staffQuota: 1, ownCount: 0, holderName: null },
  { id: 2, name: 'Заместитель директора', kind: 'leadership', positions: [], subdivisions: [], parentId: 1, sortOrder: 0, staffQuota: 1, ownCount: 1, holderName: 'Аманов Мухамедали' },
  { id: 3, name: 'Отдел кадров', kind: 'unit', positions: [], subdivisions: [], parentId: 1, sortOrder: 1, staffQuota: 5, ownCount: 5, holderName: null },
  { id: 6, name: 'Бухгалтерия', kind: 'unit', positions: [], subdivisions: [], parentId: 1, sortOrder: 2, staffQuota: 6, ownCount: 0, holderName: null },
  { id: 4, name: 'Управление контроля', kind: 'unit', positions: [], subdivisions: [], parentId: 2, sortOrder: 0, staffQuota: 8, ownCount: 6, holderName: null },
  { id: 5, name: 'Территориальные подразделения (ПССИ)', kind: 'territorial', positions: [], subdivisions: [], parentId: 4, sortOrder: 0, staffQuota: 392, ownCount: 0, holderName: null },
]
const TERRITORIAL = [
  { id: 40, name: 'Аламудун райондук САКБ', regionId: 7, regionName: 'Чуйская область', count: 14 },
]
const PEOPLE = [
  { accountId: 9, fullName: 'Кубатбеков Мелисбек', position: 'Персоналды башкаруу бөлүмүнүн башчысы', pssiName: 'Центральный аппарат', hasAvatar: false, updatedAt: '2026-11-11T00:00:00Z', byPosition: true, bySubdivision: false, pinned: false },
]

const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const path = String(url)
  if (init?.method === 'PATCH') return new Response(JSON.stringify(UNITS))
  const body = path.includes('/people')
    ? PEOPLE
    : path.includes('/territorial')
      ? TERRITORIAL
      : UNITS
  return new Response(JSON.stringify(body))
})

const patches = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'PATCH')
    .map(([url, init]) => ({
      id: String(url).split('/').pop(),
      body: JSON.parse(String(init!.body)) as unknown,
    }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  fetchMock.mockClear()
  access.rights = new Set()
})

function renderChart() {
  vi.stubGlobal('fetch', fetchMock)
  return renderWithProviders(
    <ToastProvider>
      <UnitChart editing={null} onEditingChange={() => {}} />
    </ToastProvider>,
  )
}

describe('UnitChart', () => {
  // Схема — из блоков: у руководства имя в блоке, у подразделения — штат
  // «всего (в самом)»; ПССИ свёрнуты до нажатия.
  it('should_draw_units_with_holder_names_and_headcount', async () => {
    renderChart()

    const tree = await screen.findByRole('tree', { name: 'Оргструктура' })
    const director = within(tree).getByRole('treeitem', { name: 'Директор' })
    const deputy = within(director).getByRole('treeitem', {
      name: 'Заместитель директора',
    })
    expect(within(deputy).getAllByText('Аманов Мухамедали')[0]).toBeInTheDocument()
    expect(within(tree).getByText('20 человек (6 в самом)')).toBeInTheDocument()
    expect(within(tree).getByText('5 человек')).toBeInTheDocument()
    // Территориальные свёрнуты: областей и ПССИ не видно.
    expect(within(tree).queryByText('Чуйская область')).not.toBeInTheDocument()
  })

  // Название блока и руководитель — раздельно: подпись должности сверху,
  // ниже, за чертой, — человек с инициалами, а не одна сплошная колонка.
  it('should_set_the_holder_apart_from_the_block_title', async () => {
    renderChart()

    const tree = await screen.findByRole('tree', { name: 'Оргструктура' })
    const deputy = within(tree).getByRole('treeitem', {
      name: 'Заместитель директора',
    })
    const holder = within(deputy).getByRole('group', {
      name: 'Руководитель: Аманов Мухамедали',
    })
    expect(holder).toHaveTextContent('АМ')
    expect(within(deputy).getByText('Заместитель директора')).not.toHaveTextContent(
      'Аманов',
    )
  })

  it('should_open_regions_and_pssi_inside_the_territorial_block', async () => {
    renderChart()

    const tree = await screen.findByRole('tree', { name: 'Оргструктура' })
    fireEvent.click(
      within(tree).getByRole('button', {
        name: 'Развернуть «Территориальные подразделения (ПССИ)»',
      }),
    )
    const region = within(tree).getByRole('treeitem', { name: 'Чуйская область' })
    fireEvent.click(
      within(region).getByRole('button', { name: 'Развернуть «Чуйская область»' }),
    )
    expect(
      within(region).getByRole('treeitem', { name: 'Аламудун райондук САКБ' }),
    ).toBeInTheDocument()
  })

  // Нажатие на блок — люди в нём.
  it('should_list_the_people_of_a_unit_on_click', async () => {
    renderChart()

    const tree = await screen.findByRole('tree', { name: 'Оргструктура' })
    fireEvent.click(within(tree).getByText('Отдел кадров'))

    const list = await screen.findByRole('list', { name: 'Отдел кадров' })
    expect(within(list).getByText('Кубатбеков Мелисбек')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/org/units/3/people'),
      expect.anything(),
    )
    // Без `accounts.manage` посадить в блок нельзя.
    expect(
      screen.queryByRole('button', { name: /Убрать из блока/ }),
    ).not.toBeInTheDocument()
  })

  it('should_offer_the_block_menu_only_with_configuration_manage', async () => {
    renderChart()
    await screen.findByRole('tree', { name: 'Оргструктура' })
    expect(
      screen.queryByRole('button', { name: 'Действия: Директор' }),
    ).not.toBeInTheDocument()
  })

  it('should_offer_the_block_menu_with_configuration_manage', async () => {
    access.rights = new Set(['configuration.manage'])
    renderChart()
    await screen.findByRole('tree', { name: 'Оргструктура' })
    expect(
      screen.getByRole('button', { name: 'Действия: Директор' }),
    ).toBeInTheDocument()
  })

  // Подчинённые одного блока — в один ряд на одном уровне: чем ниже блок,
  // тем ниже звание, поэтому столбиков нет. Двигаются только левее/правее.
  it('should_move_every_sibling_left_and_right_in_one_row', async () => {
    access.rights = new Set(['configuration.manage'])
    // jsdom не знает DOMMatrixReadOnly и DOMPoint, а полотно переводит ими
    // фокус на карточке в координаты дерева; для теста меню хватает
    // единичной матрицы.
    class Identity {
      inverse(): Identity {
        return this
      }
      transformPoint(point: { x: number; y: number }) {
        return point
      }
    }
    vi.stubGlobal('DOMMatrixReadOnly', Identity)
    vi.stubGlobal(
      'DOMPoint',
      class {
        x: number
        y: number
        constructor(x = 0, y = 0) {
          this.x = x
          this.y = y
        }
      },
    )
    const user = userEvent.setup()
    renderChart()
    await screen.findByRole('tree', { name: 'Оргструктура' })

    await user.click(screen.getByRole('button', { name: 'Действия: Отдел кадров' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: 'Переместить левее' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Переместить правее' })).toBeInTheDocument()
    expect(within(menu).queryByRole('menuitem', { name: /выше|ниже/ })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Действия: Заместитель директора' }))
    const deputyMenu = await screen.findByRole('menu')
    expect(within(deputyMenu).getByRole('menuitem', { name: 'Переместить правее' })).toBeInTheDocument()
    expect(within(deputyMenu).queryByRole('menuitem', { name: 'Переместить левее' })).not.toBeInTheDocument()
  })

  // Блок тянут за ручку по своему ряду: отпустили левее всех соседей —
  // встал первым, порядок ряда перенумерован подряд.
  it('should_drag_a_block_to_the_front_of_its_row', async () => {
    access.rights = new Set(['configuration.manage'])
    // jsdom не знает событий указателя: без PointerEvent пропали бы
    // координаты, без захвата указателя ручка упала бы на первом нажатии.
    vi.stubGlobal(
      'PointerEvent',
      class extends MouseEvent {
        pointerId: number
        constructor(type: string, init: PointerEventInit = {}) {
          super(type, init)
          this.pointerId = init.pointerId ?? 0
        }
      },
    )
    HTMLElement.prototype.setPointerCapture = vi.fn()
    const lefts: Record<string, number> = { '2': 0, '3': 300, '6': 600 }
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const left = lefts[this.getAttribute('data-unit-id') ?? ''] ?? 0
        return { left, right: left + 256, width: 256, top: 0, bottom: 60, height: 60, x: left, y: 0, toJSON: () => ({}) } as DOMRect
      },
    )
    renderChart()
    await screen.findByRole('tree', { name: 'Оргструктура' })

    const handle = screen.getByRole('button', { name: 'Перетащить «Бухгалтерия»' })
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 700 })
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 60 })
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 60 })

    await waitFor(() => expect(patches()).toHaveLength(3))
    expect(patches()).toEqual([
      { id: '6', body: { sortOrder: 0 } },
      { id: '2', body: { sortOrder: 1 } },
      { id: '3', body: { sortOrder: 2 } },
    ])
  })

  it('should_hide_the_drag_handle_without_configuration_manage', async () => {
    renderChart()
    await screen.findByRole('tree', { name: 'Оргструктура' })
    expect(screen.queryByRole('button', { name: /Перетащить/ })).not.toBeInTheDocument()
  })
})

