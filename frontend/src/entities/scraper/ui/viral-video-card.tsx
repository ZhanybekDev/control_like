import { useState } from 'react'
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
import { Badge, Button, Card } from '@/shared/ui'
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
      className="flex items-center gap-1.5 text-sm text-muted-foreground"
      aria-label={label}
    >
      <Icon className="size-4 shrink-0" />
      {formatCount(value)}
    </div>
  )
}

export function ViralVideoCard({ video }: { video: ScrapedVideo }) {
  const [imageFailed, setImageFailed] = useState(false)
  const showImage = Boolean(video.previewUrl) && !imageFailed

  return (
    <Card className="flex flex-col gap-3 overflow-hidden p-0">
      <div className="relative aspect-[9/16] w-full bg-muted">
        {showImage ? (
          <img
            src={video.previewUrl ?? ''}
            alt={`Reel @${video.author}`}
            loading="lazy"
            className="size-full object-cover"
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
      </div>

      <div className="flex flex-col gap-2 px-3 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium">@{video.author}</span>
          {video.isKyrgyzstan ? (
            <Badge variant="outline" className="gap-1 font-normal">
              <MapPin className="size-3" />
              KG
            </Badge>
          ) : null}
          {video.isAd ? (
            <Badge variant="outline" className="gap-1 font-normal">
              <Megaphone className="size-3" />
              Реклама
            </Badge>
          ) : null}
        </div>

        {video.description ? (
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {video.description}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Metric icon={Eye} label="Просмотры" value={video.views} />
          <Metric icon={Heart} label="Лайки" value={video.likes} />
          <Metric icon={MessageCircle} label="Комментарии" value={video.comments} />
        </div>

        {video.url ? (
          <Button asChild variant="outline" size="sm" className="w-full">
            <a href={video.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              Открыть в Instagram
            </a>
          </Button>
        ) : null}
      </div>
    </Card>
  )
}
