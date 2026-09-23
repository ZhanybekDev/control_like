import { createPortal } from 'react-dom'
import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/shared/lib/test-utils'
import { OrgTree } from './org-tree'
import type { OrgCardData, OrgCardHolder, OrgTreeNode } from '../model/types'

interface Person {
  name: string
}

const node = (
  id: number,
  parentId: number | null,
  name: string,
  childCount = 0,
): OrgTreeNode<Person> => ({ id, parentId, data: { name }, childCount })

/** Директор → (Зам, Кадры); у зама один подчинённый. */
const TREE: OrgTreeNode<Person>[] = [
  node(1, null, 'Директор', 2),
  node(2, 1, 'Зам', 1),
  node(3, 1, 'Кадры'),
  node(4, 2, 'Менеджер'),
]

const renderTree = (over: Partial<Parameters<typeof OrgTree<Person>>[0]> = {}) =>
  renderWithProviders(
    <OrgTree<Person>
      nodes={TREE}
      ariaLabel="Оргструктура"
      labelOf={(item) => item.data.name}
      renderNode={(context) => <span>{context.data.name}</span>}
      {...over}
    />,
  )

const item = (name: string): HTMLElement =>
  screen.getByRole('treeitem', { name })

describe('OrgTree', () => {
  it('should_expose_the_aria_tree_pattern', () => {
    renderTree({ defaultExpanded: 'all' })

    expect(screen.getByRole('tree', { name: 'Оргструктура' })).toBeVisible()
    expect(item('Директор')).toHaveAttribute('aria-level', '1')
    expect(item('Зам')).toHaveAttribute('aria-level', '2')
    expect(item('Менеджер')).toHaveAttribute('aria-level', '3')
    // Второй из двух детей директора.
    expect(item('Кадры')).toHaveAttribute('aria-posinset', '2')
    expect(item('Кадры')).toHaveAttribute('aria-setsize', '2')
    // Лист не объявляет раскрытие вовсе — раскрывать нечего.
    expect(item('Менеджер')).not.toHaveAttribute('aria-expanded')
  })

  it('should_start_with_everything_collapsed_when_asked', () => {
    renderTree({ defaultExpanded: 'none' })

    expect(item('Директор')).toHaveAttribute('aria-expanded', 'false')
    // Виден только корень: его подчинённых ещё не раскрывали.
    expect(screen.queryByText('Зам')).toBeNull()
    expect(screen.queryByText('Кадры')).toBeNull()
  })

  it('should_start_with_only_the_roots_open', () => {
    renderTree()

    expect(item('Директор')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Зам')).toBeVisible()
    // Ветка зама свёрнута: его подчинённого ещё не видно.
    expect(screen.queryByText('Менеджер')).toBeNull()
  })

  // Tab входит в дерево и выходит из него, а не обходит сорок человек.
  it('should_keep_exactly_one_node_in_the_tab_order', () => {
    renderTree({ defaultExpanded: 'all' })

    const focusable = screen
      .getAllByRole('treeitem')
      .map((node) => node.querySelector<HTMLElement>(':scope > [tabindex]'))
      .filter((element): element is HTMLElement => element !== null)

    expect(focusable).toHaveLength(4)
    expect(focusable.filter((element) => element.tabIndex === 0)).toHaveLength(1)
  })

  describe('обход с клавиатуры', () => {
    const focused = (): string => document.activeElement?.textContent ?? ''

    it('should_walk_visible_nodes_with_up_and_down', async () => {
      const user = userEvent.setup()
      renderTree({ defaultExpanded: 'all' })

      await user.tab()
      expect(focused()).toBe('Директор')

      await user.keyboard('{ArrowDown}')
      expect(focused()).toBe('Зам')
      await user.keyboard('{ArrowDown}')
      expect(focused()).toBe('Менеджер')
      await user.keyboard('{ArrowUp}')
      expect(focused()).toBe('Зам')
    })

    // Свёрнутая ветка пропускается целиком, а не обходится вслепую.
    it('should_skip_a_collapsed_branch', async () => {
      const user = userEvent.setup()
      renderTree()

      await user.tab()
      await user.keyboard('{ArrowDown}')
      expect(focused()).toBe('Зам')
      await user.keyboard('{ArrowDown}')
      expect(focused()).toBe('Кадры')
    })

    it('should_open_a_node_with_right_then_step_into_it', async () => {
      const user = userEvent.setup()
      renderTree()

      await user.tab()
      await user.keyboard('{ArrowDown}')
      expect(item('Зам')).toHaveAttribute('aria-expanded', 'false')

      await user.keyboard('{ArrowRight}')
      expect(item('Зам')).toHaveAttribute('aria-expanded', 'true')

      await user.keyboard('{ArrowRight}')
      expect(focused()).toBe('Менеджер')
    })

    it('should_collapse_with_left_then_step_out_to_the_parent', async () => {
      const user = userEvent.setup()
      renderTree({ defaultExpanded: 'all' })

      await user.tab()
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowLeft}')
      expect(item('Зам')).toHaveAttribute('aria-expanded', 'false')

      await user.keyboard('{ArrowLeft}')
      expect(focused()).toBe('Директор')
    })

    it('should_jump_to_the_first_and_last_visible_node', async () => {
      const user = userEvent.setup()
      renderTree({ defaultExpanded: 'all' })

      await user.tab()
      await user.keyboard('{End}')
      expect(focused()).toBe('Кадры')
      await user.keyboard('{Home}')
      expect(focused()).toBe('Директор')
    })

    it('should_activate_a_node_with_enter', async () => {
      const user = userEvent.setup()
      const onActivate = vi.fn()
      renderTree({ defaultExpanded: 'all', onActivate })

      await user.tab()
      await user.keyboard('{Enter}')

      expect(onActivate).toHaveBeenCalledTimes(1)
      expect(onActivate.mock.calls[0][0].data).toEqual({ name: 'Директор' })
    })

    // Без своего действия Enter делает единственное осмысленное — раскрывает.
    it('should_toggle_with_enter_when_there_is_no_action', async () => {
      const user = userEvent.setup()
      renderTree()

      await user.tab()
      await user.keyboard('{Enter}')

      expect(item('Директор')).toHaveAttribute('aria-expanded', 'false')
    })
  })

  describe('нажатие мышью', () => {
    it('should_toggle_children_when_the_whole_card_is_clicked', async () => {
      const user = userEvent.setup()
      renderTree()

      await user.click(screen.getByText('Зам'))

      expect(item('Зам')).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText('Менеджер')).toBeVisible()
    })

    it('should_prefer_the_page_action_over_toggling_when_the_card_is_clicked', async () => {
      const user = userEvent.setup()
      const onActivate = vi.fn()
      renderTree({ onActivate })

      await user.click(screen.getByText('Зам'))

      expect(onActivate).toHaveBeenCalledTimes(1)
      expect(item('Зам')).toHaveAttribute('aria-expanded', 'false')
    })

    // Стрелка раскрытия и меню действий лежат внутри карточки: раскрой их
    // нажатие ветку ещё и через карточку — ветка тут же закрылась бы обратно.
    it('should_leave_a_click_on_a_button_inside_the_card_to_that_button', async () => {
      const user = userEvent.setup()
      const onPress = vi.fn()
      renderTree({
        renderNode: (context) => (
          <span>
            {context.data.name}
            <button type="button" onClick={onPress}>
              Действие
            </button>
          </span>
        ),
      })

      const own = within(item('Директор')).getAllByRole('button', {
        name: 'Действие',
      })[0]
      await user.click(own)

      expect(onPress).toHaveBeenCalledTimes(1)
      expect(item('Директор')).toHaveAttribute('aria-expanded', 'true')
    })

    // Меню действий и диалог подтверждения рисуются порталом в `<body>`, но в
    // дереве React остаются детьми карточки — их нажатия всплывают в неё.
    // Пункт меню — не кнопка, и выбор действия переключал бы ветку.
    it('should_ignore_clicks_that_bubble_from_a_portal', async () => {
      const user = userEvent.setup()
      const onPress = vi.fn()
      renderTree({
        renderNode: (context) => (
          <span>
            {context.data.name}
            {context.data.name === 'Зам'
              ? createPortal(
                  <div role="menuitem" tabIndex={-1} onClick={onPress}>
                    Оповестить
                  </div>,
                  document.body,
                )
              : null}
          </span>
        ),
      })

      await user.click(screen.getByRole('menuitem', { name: 'Оповестить' }))

      expect(onPress).toHaveBeenCalledTimes(1)
      expect(item('Зам')).toHaveAttribute('aria-expanded', 'false')
    })
  })

  describe('ленивая подгрузка', () => {
    it('should_ask_for_children_only_on_the_first_expand', async () => {
      const user = userEvent.setup()
      const onLoadChildren = vi.fn().mockResolvedValue(undefined)
      renderTree({ onLoadChildren })

      await user.tab()
      await user.keyboard('{ArrowDown}{ArrowRight}')
      expect(onLoadChildren).toHaveBeenCalledWith(2)

      // Свернуть и развернуть обратно — не повод спрашивать сервер заново.
      await user.keyboard('{ArrowLeft}{ArrowRight}')
      expect(onLoadChildren).toHaveBeenCalledTimes(1)
    })

    it('should_mark_the_node_busy_while_children_are_loading', async () => {
      const user = userEvent.setup()
      let release = (): void => {}
      const onLoadChildren = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            release = resolve
          }),
      )
      renderTree({ onLoadChildren })

      await user.tab()
      await user.keyboard('{ArrowDown}{ArrowRight}')
      expect(item('Зам')).toHaveAttribute('aria-busy', 'true')

      release()
      await vi.waitFor(() =>
        expect(item('Зам')).not.toHaveAttribute('aria-busy'),
      )
    })
  })

  describe('карточки по умолчанию', () => {
    const holder = (id: number, fullName: string): OrgCardHolder => ({
      id,
      fullName,
      username: null,
      pssiName: 'Бишкек',
      roleName: null,
      hasAvatar: false,
      updatedAt: '2026-09-01T00:00:00.000Z',
      isActive: true,
    })

    const taken: OrgCardData = {
      id: 1,
      title: 'Специалист',
      pssiName: 'Бишкек',
      holder: holder(10, 'Первый Человек'),
    }

    // Карточка — человек на должности: подпись с должностью, имя, меню,
    // названное его именем.
    it('should_show_the_person_under_the_position_legend', async () => {
      const user = userEvent.setup()
      renderWithProviders(
        <OrgTree<Person>
          nodes={[node(1, null, 'Специалист')]}
          ariaLabel="Оргструктура"
          labelOf={(item) => item.data.name}
          cardOf={() => taken}
          actions={[
            {
              id: 'nudge',
              label: () => 'Оповестить',
              run: () => Promise.resolve(),
            },
          ]}
        />,
      )

      const card = item('Специалист')
      expect(within(card).getByText('Специалист')).toBeInTheDocument()
      expect(within(card).getByText('Бишкек')).toBeInTheDocument()
      expect(within(card).getByText('Первый Человек')).toBeInTheDocument()

      await user.click(
        screen.getByRole('button', { name: 'Действия: Первый Человек' }),
      )
      const menu = await screen.findByRole('menu')
      expect(
        within(menu).getByRole('menuitem', { name: 'Оповестить' }),
      ).toBeInTheDocument()
    })

    // Выключенный сотрудник место не освобождает — он на карточке, но
    // приглушён, а не спрятан: иначе место читалось бы вакантным.
    it('should_dim_an_inactive_holder_instead_of_hiding_them', () => {
      renderWithProviders(
        <OrgTree<Person>
          nodes={[node(1, null, 'Специалист')]}
          ariaLabel="Оргструктура"
          labelOf={(item) => item.data.name}
          cardOf={() => ({
            ...taken,
            holder: { ...holder(10, 'Первый Человек'), isActive: false },
          })}
        />,
      )

      const name = screen.getByText('Первый Человек')
      expect(name.closest('[tabindex]')).toHaveClass('opacity-60')
      expect(screen.queryByText('Вакантно')).not.toBeInTheDocument()
    })

    // Действие, упустившее свою ошибку, не должно ни утонуть в отказе
    // промиса, ни оставить пункт меню с крутилкой навсегда.
    it('should_report_a_failed_action_and_free_its_menu_item', async () => {
      const user = userEvent.setup()
      const failure = new Error('Telegram не принял сообщение')
      const reported = vi.spyOn(console, 'error').mockImplementation(() => {})
      renderWithProviders(
        <OrgTree<Person>
          nodes={[node(1, null, 'Специалист')]}
          ariaLabel="Оргструктура"
          labelOf={(item) => item.data.name}
          cardOf={() => taken}
          actions={[
            {
              id: 'nudge',
              label: () => 'Оповестить',
              run: () => Promise.reject(failure),
            },
          ]}
        />,
      )

      await user.click(
        screen.getByRole('button', { name: 'Действия: Первый Человек' }),
      )
      await user.click(
        await screen.findByRole('menuitem', { name: 'Оповестить' }),
      )

      await waitFor(() => {
        expect(reported).toHaveBeenCalledWith(
          expect.stringContaining('nudge'),
          failure,
        )
      })
      await user.click(
        screen.getByRole('button', { name: 'Действия: Первый Человек' }),
      )
      expect(
        await screen.findByRole('menuitem', { name: 'Оповестить' }),
      ).toBeEnabled()
      reported.mockRestore()
    })

    it('should_name_a_vacant_position_and_keep_its_menu', () => {
      renderWithProviders(
        <OrgTree<Person>
          nodes={[node(1, null, 'Специалист')]}
          ariaLabel="Оргструктура"
          labelOf={(item) => item.data.name}
          cardOf={() => ({ ...taken, holder: null })}
          actions={[
            {
              id: 'delete',
              label: () => 'Удалить',
              run: () => Promise.resolve(),
            },
          ]}
        />,
      )

      expect(screen.getByText('Вакантно')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Действия: Специалист' }),
      ).toBeInTheDocument()
    })
  })

  it('should_show_a_placeholder_when_there_is_nothing_to_draw', () => {
    renderWithProviders(
      <OrgTree<Person>
        nodes={[]}
        ariaLabel="Оргструктура"
        labelOf={(item) => item.data.name}
        emptyState={<p>Пусто</p>}
      />,
    )

    expect(screen.getByText('Пусто')).toBeVisible()
    expect(screen.queryByRole('tree')).toBeNull()
  })
})
