import { useMemo, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import Lightbox, {
  stopNavigationEventsPropagation,
  type GenericSlide,
  type Slide,
} from 'yet-another-react-lightbox'
import Captions from 'yet-another-react-lightbox/plugins/captions'
import Counter from 'yet-another-react-lightbox/plugins/counter'
import Download from 'yet-another-react-lightbox/plugins/download'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import 'yet-another-react-lightbox/styles.css'
import 'yet-another-react-lightbox/plugins/captions.css'
import 'yet-another-react-lightbox/plugins/counter.css'
import { useAttachmentUrl } from '../model/attachment-scope'
import type { AttachmentView } from '../model/types'
import { VideoPlayer } from './video-player'

interface ChatVideoSlide extends GenericSlide {
  type: 'chat-video'
  attachment: AttachmentView
}

declare module 'yet-another-react-lightbox' {
  interface SlideTypes {
    'chat-video': ChatVideoSlide
  }
}

// Фото в чате не больше 2560px: четырёхкратного увеличения хватает, чтобы
// разглядеть подпись на чеке, а дальше видны только пиксели.
const MAX_ZOOM = 4
// Под плеером остаются подпись и панель просмотрщика.
const VIDEO_CHROME_HEIGHT = '9rem'
const WIDESCREEN = 16 / 9

export interface MediaViewerProps {
  items: AttachmentView[]
  index: number | null
  caption?: string
  onIndexChange: (index: number) => void
  onClose: () => void
}

/**
 * Просмотр фото и видео альбома на весь экран — yet-another-react-lightbox:
 * листание свайпом и стрелками, увеличение колесом, щипком и двойным
 * нажатием, счётчик, скачивание и подпись сообщения. Видео играет в плеере
 * чата; жесты внутри плеера (перемотка, громкость) не листают альбом.
 *
 * Грузится отдельным чанком по первому открытию — см. `MediaViewer`.
 */
export default function MediaLightbox({
  items,
  index,
  caption,
  onIndexChange,
  onClose,
}: MediaViewerProps) {
  const attachmentUrl = useAttachmentUrl()
  const { t } = useTranslation()

  const slides = useMemo<Slide[]>(
    () =>
      items.map((item): Slide => {
        const common = {
          description: caption || undefined,
          download: {
            url: attachmentUrl(item.id, 'original', { download: true }),
            filename: item.name,
          },
        }
        return item.kind === 'video'
          ? { type: 'chat-video', attachment: item, ...common }
          : {
              src: attachmentUrl(item.id, 'original'),
              alt: caption || item.name,
              width: item.width ?? undefined,
              height: item.height ?? undefined,
              ...common,
            }
      }),
    [items, caption, attachmentUrl],
  )

  const labels = useMemo(
    () => ({
      Lightbox: t('chat.viewer.lightbox'),
      Carousel: t('chat.viewer.carousel'),
      Slide: t('chat.viewer.slide'),
      'Photo gallery': t('chat.viewer.gallery'),
      Caption: t('chat.viewer.caption'),
      '{index} of {total}': t('chat.viewer.counter'),
      Previous: t('chat.viewer.previous'),
      Next: t('chat.viewer.next'),
      Close: t('chat.viewer.close'),
      'Zoom in': t('chat.viewer.zoomIn'),
      'Zoom out': t('chat.viewer.zoomOut'),
      Download: t('chat.viewer.download'),
    }),
    [t],
  )

  return (
    <Lightbox
      open={index !== null}
      index={index ?? 0}
      close={onClose}
      slides={slides}
      labels={labels}
      plugins={[Captions, Counter, Download, Zoom]}
      carousel={{ finite: true }}
      zoom={{ maxZoomPixelRatio: MAX_ZOOM, scrollToZoom: true }}
      captions={{ descriptionTextAlign: 'center', descriptionMaxLines: 4 }}
      controller={{ closeOnBackdropClick: true }}
      on={{ view: ({ index: current }) => onIndexChange(current) }}
      render={{
        slide: ({ slide, rect, offset }) =>
          slide.type === 'chat-video' ? (
            <div {...stopNavigationEventsPropagation()}>
              <VideoPlayer
                key={slide.attachment.id}
                attachment={slide.attachment}
                active={offset === 0}
                style={videoFrame(slide.attachment, rect)}
              />
            </div>
          ) : undefined,
      }}
    />
  )
}

/** Кадр видео целиком на экране: по ширине или по высоте, что упрётся раньше. */
function videoFrame(
  attachment: AttachmentView,
  rect: { width: number; height: number },
): CSSProperties {
  // Размеры есть у любого готового видео, а неготовое в просмотрщик не
  // попадает: плитка до готовности не нажимается. 16:9 — только для
  // мгновения, пока событие о готовности обгоняет перечитывание треда.
  const ratio =
    attachment.width && attachment.height
      ? attachment.width / attachment.height
      : WIDESCREEN
  return {
    aspectRatio: String(ratio),
    width: `min(${rect.width}px, calc((${rect.height}px - ${VIDEO_CHROME_HEIGHT}) * ${ratio}))`,
  }
}
