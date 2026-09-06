import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ExternalLink,
  Eye,
  Flame,
  Heart,
  ImageOff,
  MapPin,
  MessageCircle,
  Megaphone,
} from 'lucide-react'
import { Badge, Card } from '@/shared/ui'
import type { ScrapedVideo } from '../model/types'

function formatCount(value: string): string {
  return Number(value).toLocaleString('ru-RU')
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Eye
  label: string
  value: string
}) {
  return (
    <div
      className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground"
      aria-label={label}
    >
      <Icon className="size-3.5 shrink-0" />
      {formatCount(value)}
    </div>
  )
}

export function ViralVideoCard({ video }: { video: ScrapedVideo }) {
  const { t } = useTranslation()
  const [imageFailed, setImageFailed] = useState(false)
  const showImage = Boolean(video.previewUrl) && !imageFailed

  // Instagram serves roughly square-to-4:5 preview thumbnails, so the frame
  // matches 4:5 — a 9:16 frame cropped the sides off and zoomed what was left.
  const thumbnail = (
    <>
      {showImage ? (
        <img
          src={video.previewUrl ?? ''}
          alt={`Reel @${video.author}`}
          loading="lazy"
          className="size-full object-cover motion-safe:transition-opacity group-hover:opacity-85"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff className="size-8" />
        </div>
      )}
      <Badge className="absolute left-2 top-2 gap-1" variant="secondary">
        <Flame className="size-3.5" />
        {video.viralScore.toLocaleString('ru-RU')}
      </Badge>
    </>
  )

  const frameClass = 'relative aspect-[4/5] w-full overflow-hidden bg-muted'

  return (
    <Card className="flex h-full flex-col gap-2.5 overflow-hidden p-0">
      {video.url ? (
        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Открыть reel @${video.author} в Instagram`}
          className={`group block ${frameClass} focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}
        >
          {thumbnail}
          <ExternalLink className="absolute right-2 top-2 size-4 text-foreground opacity-0 drop-shadow motion-safe:transition-opacity group-hover:opacity-100" />
        </a>
      ) : (
        <div className={frameClass}>{thumbnail}</div>
      )}

      <div className="flex flex-1 flex-col gap-1.5 px-3 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="max-w-full truncate text-sm font-medium">
            @{video.author}
          </span>
          {video.isKyrgyzstan ? (
            <Badge variant="outline" className="gap-1 font-normal">
              <MapPin className="size-3" />
              KG
            </Badge>
          ) : null}
          {video.isAd ? (
            <Badge variant="outline" className="gap-1 font-normal">
              <Megaphone className="size-3" />
              {t('monitoring.reklama')}
            </Badge>
          ) : null}
        </div>

        {video.description ? (
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {video.description}
          </p>
        ) : null}

        {/* mt-auto pins the numbers to the bottom so every card in a row lines
            up, whatever its description and badges did to the height above. */}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
          <Metric icon={Eye} label={t('monitoring.views')} value={video.views} />
          <Metric icon={Heart} label={t('monitoring.likes')} value={video.likes} />
          <Metric icon={MessageCircle} label={t('monitoring.comments')} value={video.comments} />
        </div>
      </div>
    </Card>
  )
}
