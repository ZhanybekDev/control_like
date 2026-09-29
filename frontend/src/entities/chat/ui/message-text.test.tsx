import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { splitLinks } from '../lib/split-links'
import { MessageText } from './message-text'

describe('splitLinks', () => {
  it('should_cut_a_link_out_of_the_sentence_without_the_final_dot', () => {
    expect(splitLinks('Акты тут: https://ssi.kg/docs.')).toEqual([
      { text: 'Акты тут: ', href: null },
      { text: 'https://ssi.kg/docs', href: 'https://ssi.kg/docs' },
      { text: '.', href: null },
    ])
  })

  it('should_open_a_bare_domain_over_https', () => {
    expect(splitLinks('пишите в t.me/ssi_kg')).toEqual([
      { text: 'пишите в ', href: null },
      { text: 't.me/ssi_kg', href: 'https://t.me/ssi_kg' },
    ])
  })

  it('should_turn_an_email_into_a_mailto_link', () => {
    expect(splitLinks('hr@ssi.kg')).toEqual([
      { text: 'hr@ssi.kg', href: 'mailto:hr@ssi.kg' },
    ])
  })

  it('should_keep_text_without_links_whole', () => {
    expect(splitLinks('Просто текст')).toEqual([{ text: 'Просто текст', href: null }])
  })
})

describe('MessageText', () => {
  it('should_render_links_that_open_in_a_new_tab_without_the_opener', () => {
    render(<MessageText text="См. https://ssi.kg" mine={false} />)
    const link = screen.getByRole('link', { name: 'https://ssi.kg' })
    expect(link).toHaveAttribute('href', 'https://ssi.kg')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('should_never_make_a_script_url_clickable', () => {
    render(<MessageText text="javascript:alert(1)" mine />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument()
  })
})
