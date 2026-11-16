import { useTranslation } from 'react-i18next'
import { FileText, Film, ImageIcon, X } from 'lucide-react'
import { cn } from '@/shared/lib'
import type { PendingUpload } from '../lib/use-pending-uploads'

/** Файл в черновике: превью, прогресс загрузки или причина сбоя, «убрать». */
export function PendingChip({ item, onRemove }: { item: PendingUpload; onRemove: () => void }) {
  const { t } = useTranslation()
  const failed = item.status === 'failed'
  const hashing = item.status === 'hashing'
  const uploading = item.status === 'uploading' || hashing
  return (
    <li
      aria-label={item.name}
      className={cn(
        'relative flex h-14 max-w-56 shrink-0 items-center gap-2 rounded-lg border bg-card pr-8 pl-1.5',
        failed ? 'border-destructive' : 'border-border',
      )}
    >
      <span className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
        {item.shape === 'image' && item.previewUrl ? (
          <img src={item.previewUrl} alt="" className="size-full object-cover" />
        ) : item.shape === 'video' ? (
          <Film aria-hidden className="size-5" strokeWidth={1.5} />
        ) : item.shape === 'image' ? (
          <ImageIcon aria-hidden className="size-5" strokeWidth={1.5} />
        ) : (
          <FileText aria-hidden className="size-5" strokeWidth={1.5} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium">{item.name}</span>
        {hashing && <span className="block text-[11px] text-muted-foreground">{t('chat.composer.hashingFile')}</span>}
        {uploading ? (
          <span
            role="progressbar"
            aria-label={hashing ? t('chat.composer.hashingFile') : t('chat.composer.uploadingFile', { name: item.name })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(item.progress * 100)}
            className="mt-1.5 block h-1 w-24 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="block h-full rounded-full bg-primary transition-[width] duration-200"
              style={{ width: `${Math.max(4, item.progress * 100)}%` }}
            />
          </span>
        ) : (
          <span className={cn('block text-[11px]', failed ? 'text-destructive' : 'text-muted-foreground')}>
            {failed ? t('chat.composer.uploadFailed') : t('chat.composer.uploadReady')}
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={t('chat.composer.removeFile', { name: item.name })}
        className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </li>
  )
}
