import { describe, expect, it } from 'vitest'
import { parentPath, startPath } from './paths'

describe('startPath', () => {
  it('should_open_the_screen_the_bot_button_points_to', () => {
    expect(startPath('?to=%2Ftasks%2F12')).toBe('/tasks/12')
    expect(startPath('?to=%2Fchats%2F7%25D0%25B0')).toBe('/chats/7%D0%B0')
    expect(startPath('?to=%2Fkpd%2Ftoday')).toBe('/kpd/today')
    expect(startPath('?to=%2Fkpd%2F2026-09-01')).toBe('/kpd/2026-09-01')
  })

  it('should_start_at_home_without_a_target', () => {
    expect(startPath('')).toBe('/')
  })

  // Адрес собирает бот, но открыть его может кто угодно: чужой путь не должен
  // превращаться в экран.
  it('should_ignore_a_target_the_app_does_not_have', () => {
    expect(startPath('?to=%2Fcontracts')).toBe('/')
    expect(startPath('?to=https%3A%2F%2Fevil.example')).toBe('/')
    expect(startPath('?to=%2Fkpd%2Fyesterday')).toBe('/')
  })
})

describe('parentPath', () => {
  it('should_go_one_level_up', () => {
    expect(parentPath('/tasks/12')).toBe('/tasks')
    expect(parentPath('/kpd/2026-09-01')).toBe('/kpd')
    expect(parentPath('/chats')).toBe('/')
  })
})
