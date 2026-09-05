import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { whatsappChatUrl } from '@/shared/lib'
import { WhatsappLink } from './whatsapp-link'

describe('whatsappChatUrl', () => {
  // wa.me принимает только цифры: плюс и пробелы ломают ссылку, а показываем
  // мы номер по-прежнему в человеческом виде.
  it('should_strip_everything_but_digits', () => {
    expect(whatsappChatUrl('+996 509 311 322')).toBe('https://wa.me/996509311322')
    expect(whatsappChatUrl('+996509311322')).toBe('https://wa.me/996509311322')
  })

  // У части перенесённых из кадрового списка записей телефона нет вовсе, и
  // ссылка в никуда открыла бы пустой WhatsApp.
  it('should_give_no_link_without_a_number', () => {
    expect(whatsappChatUrl(null)).toBeNull()
    expect(whatsappChatUrl('')).toBeNull()
    expect(whatsappChatUrl('—')).toBeNull()
  })
})

describe('WhatsappLink', () => {
  it('should_open_the_chat_in_a_new_tab_without_leaking_the_referrer', () => {
    render(<WhatsappLink phone="+996 509 311 322" />)

    const link = screen.getByRole('link', { name: /996/ })
    expect(link).toHaveAttribute('href', 'https://wa.me/996509311322')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    // Номер остаётся читаемым: ссылка меняет поведение, а не запись.
    expect(link).toHaveTextContent('+996 509 311 322')
  })

  it('should_render_a_dash_instead_of_an_empty_link', () => {
    render(<WhatsappLink phone={null} />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
