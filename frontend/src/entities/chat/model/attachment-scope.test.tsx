import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ObservedAttachmentScope, useAttachmentUrl } from './attachment-scope'

function Links() {
  const url = useAttachmentUrl()
  return (
    <div>
      <a href={url('file-id', 'original', { download: true })}>download</a>
      <img src={url('file-id', 'thumb')} alt="thumb" />
      <video
        src={url('file-id', 'original')}
        poster={url('file-id', 'poster')}
        data-testid="video"
      />
    </div>
  )
}

describe('attachment authorization scope', () => {
  it('includes roomId for original, download, preview, video and poster of an observed room', () => {
    render(
      <ObservedAttachmentScope.Provider value={41}>
        <Links />
      </ObservedAttachmentScope.Provider>,
    )
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/api/chat/observed-rooms/41/attachments/file-id/original?download=1',
    )
    expect(screen.getByAltText('thumb')).toHaveAttribute(
      'src',
      '/api/chat/observed-rooms/41/attachments/file-id/thumb',
    )
    expect(screen.getByTestId('video')).toHaveAttribute(
      'src',
      '/api/chat/observed-rooms/41/attachments/file-id/original',
    )
    expect(screen.getByTestId('video')).toHaveAttribute(
      'poster',
      '/api/chat/observed-rooms/41/attachments/file-id/poster',
    )
  })
  it('preserves existing participant file URLs', () => {
    render(<Links />)
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/api/chat/attachments/file-id/original?download=1',
    )
  })
})
