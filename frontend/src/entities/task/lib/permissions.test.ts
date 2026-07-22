import { describe, expect, it } from 'vitest'
import type { Task, TaskStatus } from '../model/types'
import {
  canAccept,
  canDelete,
  canEditContent,
  canSetStatus,
  isOwner,
  isParticipant,
} from './permissions'

const ANNA = { id: 1, username: 'anna' }
const IVAN = { id: 2, username: 'ivan' }
const OLEG_ID = 99

// «я выдаю»: anna gives ivan a task, so anna is creator and giver.
function given(status: TaskStatus = 'Новое'): Task {
  return {
    id: 1,
    title: 'Отчёт',
    description: '',
    deadline: null,
    status,
    createdAt: '2026-07-20T10:00:00.000Z',
    updatedAt: '2026-07-20T10:00:00.000Z',
    assignee: IVAN,
    createdBy: ANNA,
    assignedBy: ANNA,
  }
}

// «мне выдали»: anna records a task ivan gave her — she is creator and
// assignee, ivan is the giver.
function received(status: TaskStatus = 'Новое'): Task {
  return { ...given(status), assignee: ANNA, createdBy: ANNA, assignedBy: IVAN }
}

describe('task permissions', () => {
  it('should_treat_creator_and_giver_as_owners', () => {
    expect(isOwner(given(), ANNA.id)).toBe(true)
    expect(isOwner(given(), IVAN.id)).toBe(false)
    // In «мне выдали» both sides own it: anna entered it, ivan gave it.
    expect(isOwner(received(), ANNA.id)).toBe(true)
    expect(isOwner(received(), IVAN.id)).toBe(true)
  })

  it('should_treat_only_the_three_named_people_as_participants', () => {
    expect(isParticipant(given(), ANNA.id)).toBe(true)
    expect(isParticipant(given(), IVAN.id)).toBe(true)
    expect(isParticipant(given(), OLEG_ID)).toBe(false)
  })

  it('should_let_only_the_assignee_move_the_status', () => {
    expect(canSetStatus(given(), IVAN.id)).toBe(true)
    expect(canSetStatus(given(), ANNA.id)).toBe(false)
  })

  it('should_let_only_the_giver_accept_completed_work', () => {
    expect(canAccept(given('Выполнено'), ANNA.id)).toBe(true)
    expect(canAccept(given('Выполнено'), IVAN.id)).toBe(false)
    expect(canAccept(given('В работе'), ANNA.id)).toBe(false)
  })

  it('should_not_let_the_creator_accept_a_task_given_to_them', () => {
    expect(canAccept(received('Выполнено'), ANNA.id)).toBe(false)
    expect(canAccept(received('Выполнено'), IVAN.id)).toBe(true)
  })

  it('should_freeze_content_and_status_once_accepted', () => {
    expect(canEditContent(given('Принято'), ANNA.id)).toBe(false)
    expect(canSetStatus(given('Принято'), IVAN.id)).toBe(false)
    // Deletion survives, so an accepted task can still be cleaned up.
    expect(canDelete(given('Принято'), ANNA.id)).toBe(true)
  })

  it('should_refuse_content_edits_from_an_assignee_who_is_not_an_owner', () => {
    expect(canEditContent(given(), IVAN.id)).toBe(false)
    expect(canDelete(given(), IVAN.id)).toBe(false)
  })
})
