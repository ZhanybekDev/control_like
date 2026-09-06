import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, Loader2, SwitchCamera, TriangleAlert } from 'lucide-react'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/ui'
import { cn, useCamera } from '@/shared/lib'
import { useCheckin } from '@/entities/attendance'

/**
 * Съёмка внутри диалога, а не в самой карточке.
 *
 * Карточка «Мой рабочий день» живёт на Главной — посадочной странице каждого
 * сотрудника. Камера, поднимаемая при её отрисовке, спрашивала бы разрешение у
 * всех подряд: у отметившегося из Telegram, у зашедшего посмотреть дни
 * рождения, у администратора, который не отмечается вовсе. Браузер вдобавок
 * запоминает отказ для всего сайта — отмахнувшийся однажды потом не смог бы
 * отметиться и не понял бы, почему.
 *
 * Поэтому хук живёт здесь: диалог открывают осознанно, а его закрытие
 * размонтирует компонент и гарантированно останавливает поток. `autoStart`
 * оправдан ровно этим — компонент существует только ради съёмки, и гасить
 * камеру в нём нечем, кроме размонтирования.
 */
function CaptureBody({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const checkin = useCheckin()
  const {
    videoRef,
    state,
    facing,
    canSwitch,
    switchCamera,
    start,
    grabFrame,
  } = useCamera({ autoStart: true })
  const [notice, setNotice] = useState('')

  async function shoot(): Promise<void> {
    const frame = await grabFrame()
    if (!frame) {
      setNotice('Камера ещё не готова — подождите секунду.')
      return
    }
    setNotice('')
    checkin.mutate(frame, { onSuccess: onDone })
  }

  if (state === 'denied' || state === 'missing') {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {state === 'missing'
            ? 'Камера не найдена или занята другим приложением. Отметиться можно из Telegram с телефона.'
            : 'Приход отмечается живым кадром, поэтому без доступа к камере отметка не работает. Разрешите доступ в настройках браузера и попробуйте снова.'}
        </p>
        <Button
          variant="outline"
          className="w-full"
          onClick={() => void start()}
        >
          {t('checkin.retry')}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-lg bg-black">
        {/* Зеркалим только фронтальную: на тыловой перевернулся бы текст на
            доске или мониторе. */}
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={cn(
            'aspect-video w-full object-cover',
            facing === 'user' && '-scale-x-100',
          )}
        />
        {state !== 'ready' ? (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-white">
            {t('checkin.startingCamera')}
          </p>
        ) : null}
        {canSwitch && state === 'ready' ? (
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label={
              facing === 'user'
                ? 'Переключить на тыловую камеру'
                : 'Переключить на фронтальную камеру'
            }
            className="absolute right-3 bottom-3"
            onClick={switchCamera}
          >
            <SwitchCamera />
          </Button>
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">
        {facing === 'user'
          ? 'Снимите себя или переключитесь на рабочее место.'
          : 'Наведите камеру на рабочее место или переключитесь на себя.'}
      </p>

      {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
      {checkin.isError ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {checkin.error.message}
        </p>
      ) : null}

      <Button
        className="w-full"
        disabled={state !== 'ready' || checkin.isPending}
        onClick={() => void shoot()}
      >
        {checkin.isPending ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Camera className="size-4" />
        )}
        {t('checkin.captureAndCheckin')}
      </Button>
    </div>
  )
}

export function CaptureCheckinDialog() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full">
          <Camera className="size-4" />
          {t('checkin.otmetitPrihod')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('checkin.otmetitPrihod')}</DialogTitle>
          <DialogDescription>
            {t('checkin.prihodPodtverzhdaetsyaZhivymKadrom')}
          </DialogDescription>
        </DialogHeader>
        {/* Тело монтируется только когда диалог открыт — иначе камера
            запускалась бы вместе с Главной. */}
        {open ? <CaptureBody onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}
