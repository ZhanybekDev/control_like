import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/shared/lib/test-utils'
import type { AttachmentView } from '../model/types'
import { FileCard } from './message-media'

function fileAttachment(over: Partial<AttachmentView> = {}): AttachmentView {
  return {
    id: 'a1',
    kind: 'file',
    status: 'ready',
    mime: 'text/csv',
    size: 1_825_280,
    name: 'timesheet.csv',
    width: null,
    height: null,
    durationMs: null,
    hasThumb: false,
    hasPoster: false,
    failureReason: null,
    ...over,
  }
}

describe('FileCard', () => {
  it('should_offer_a_download_once_the_server_has_prepared_the_file', () => {
    renderWithProviders(<FileCard attachment={fileAttachment()} mine={false} />)
    const link = screen.getByRole('link', { name: /timesheet\.csv/ })
    expect(link).toHaveAttribute('href', '/api/chat/attachments/a1/original?download=1')
    expect(link).toHaveAttribute('download', 'timesheet.csv')
  })

  // Пока сервер сжимает документ и сверяет его с хранимыми, ссылка ответила
  // бы 404 — вместо неё видно, что файл готовится.
  it('should_show_that_the_file_is_being_prepared_instead_of_a_dead_link', () => {
    renderWithProviders(
      <FileCard attachment={fileAttachment({ status: 'processing' })} mine={false} />,
    )
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Обрабатывается…')).toBeInTheDocument()
  })

  it('should_explain_why_a_file_could_not_be_prepared', () => {
    renderWithProviders(
      <FileCard
        attachment={fileAttachment({ status: 'failed', failureReason: 'Файл повреждён' })}
        mine
      />,
    )
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Файл повреждён')).toBeInTheDocument()
  })
})
