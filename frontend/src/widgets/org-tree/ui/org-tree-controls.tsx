import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/shared/ui'
import type { TreeZoom } from '../model/use-tree-zoom'

/**
 * Кнопки полотна: масштаб и вписывание.
 *
 * Колесо и щипок знают не все, а кнопки видно. Подпись с процентами — сама
 * кнопка возврата к 1:1: отдельная кнопка «сброс» рядом с числом читалась бы
 * как две разные вещи, а это одна.
 *
 * Масштаб берётся подпиской на полотно, а не через состояние дерева: во время
 * щипка он меняется десятки раз в секунду, и перерисовываться должна одна
 * подпись, а не дерево целиком.
 */
export function OrgTreeControls({ zoom }: { zoom: TreeZoom }) {
  const { t } = useTranslation()
  const scale = useSyncExternalStore(zoom.subscribe, zoom.getScale)
  const percent = t('org.percent', { percent: Math.round(scale * 100) })

  return (
    <div
      role="group"
      aria-label={t('org.zoom.label')}
      className="absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border border-border bg-background/90 p-1 shadow-sm backdrop-blur"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t('org.zoom.out')}
        title={t('org.zoom.out')}
        onClick={zoom.zoomOut}
      >
        <ZoomOut />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t('org.zoom.reset', { percent })}
        title={t('org.zoom.reset', { percent })}
        className="w-14 tabular-nums"
        onClick={zoom.reset}
      >
        {percent}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t('org.zoom.in')}
        title={t('org.zoom.in')}
        onClick={zoom.zoomIn}
      >
        <ZoomIn />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={t('org.zoom.fit')}
        title={t('org.zoom.fit')}
        onClick={zoom.fit}
      >
        <Maximize />
      </Button>
    </div>
  )
}
