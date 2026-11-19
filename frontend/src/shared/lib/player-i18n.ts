import {
  En,
  type TranslateDictionary,
  type TranslateKeys,
} from 'media-chrome/dist/lang/en.js'
import { addTranslation, setLanguage } from 'media-chrome/dist/utils/i18n.js'
import { i18next, LANGUAGES } from '@/shared/i18n'

/**
 * Подписи Media Chrome → ключи наших каталогов. Заглавная форма — подсказка
 * над кнопкой, строчная — имя для экранного диктора; по-русски и
 * по-кыргызски это одна и та же фраза.
 *
 * Здесь — всё, что может показать тема Minimal: AirPlay появляется в Safari,
 * субтитры и трансляция — когда они доступны. Остальные строки библиотеки
 * (качество, прямой эфир, главы, шифрование) в плеере приложения не видны.
 */
const PLAYER_KEYS: Partial<Record<TranslateKeys, string>> = {
  'video player': 'videoPlayer',
  Play: 'play',
  play: 'play',
  Pause: 'pause',
  pause: 'pause',
  Mute: 'mute',
  mute: 'mute',
  Unmute: 'unmute',
  unmute: 'unmute',
  volume: 'volume',
  seek: 'seek',
  'playback time': 'playbackTime',
  '{currentTime} of {totalTime}': 'timeOf',
  '{time} remaining': 'remaining',
  hour: 'hour',
  hours: 'hour',
  minute: 'minute',
  minutes: 'minute',
  second: 'second',
  seconds: 'second',
  'video not loaded, unknown time.': 'notLoaded',
  'Seek backward': 'seekBackward',
  'Seek forward': 'seekForward',
  'seek back {seekOffset} seconds': 'seekBackBy',
  'seek forward {seekOffset} seconds': 'seekForwardBy',
  Captions: 'captions',
  'closed captions': 'captions',
  'Enable captions': 'enableCaptions',
  'Disable captions': 'disableCaptions',
  'Start airplay': 'startAirplay',
  'start airplay': 'startAirplay',
  'Stop airplay': 'stopAirplay',
  'stop airplay': 'stopAirplay',
  'Start casting': 'startCasting',
  'start casting': 'startCasting',
  'Stop casting': 'stopCasting',
  'stop casting': 'stopCasting',
  'Enter picture in picture mode': 'enterPip',
  'enter picture in picture mode': 'enterPip',
  'Exit picture in picture mode': 'exitPip',
  'exit picture in picture mode': 'exitPip',
  'Enter fullscreen mode': 'enterFullscreen',
  'enter fullscreen mode': 'enterFullscreen',
  'Exit fullscreen mode': 'exitFullscreen',
  'exit fullscreen mode': 'exitFullscreen',
  'media loading': 'loading',
  'Network Error': 'networkError',
  'A network error caused the media download to fail.': 'networkErrorHint',
  'Decode Error': 'decodeError',
  'A media error caused playback to be aborted. The media could be corrupt or your browser does not support this format.':
    'decodeErrorHint',
  'Source Not Supported': 'unsupported',
  'An unsupported error occurred. The server or network failed, or your browser does not support this format.':
    'unsupportedHint',
}

let registered = false

/**
 * Словари плеера на обоих языках интерфейса. Язык у Media Chrome один на
 * страницу, а `MediaController` темы спрятан в её shadow DOM — поэтому язык
 * плеера следует за языком интерфейса напрямую.
 */
export function registerPlayerTranslations(): void {
  if (registered) return
  registered = true
  for (const language of LANGUAGES) {
    const t = i18next.getFixedT(language)
    const dictionary: TranslateDictionary = { ...En }
    for (const [key, ours] of Object.entries(PLAYER_KEYS)) {
      dictionary[key as TranslateKeys] = t(`player.${ours}`)
    }
    addTranslation(language, dictionary)
  }
  setLanguage(i18next.language)
  i18next.on('languageChanged', setLanguage)
}
