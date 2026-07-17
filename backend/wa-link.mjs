// Самостоятельная привязка WhatsApp через QR.
// Запуск:  cd backend && node wa-link.mjs
// 1. Скрипт стартует с чистой сессии и показывает QR (в терминале + файл wa-qr.png).
// 2. На телефоне: WhatsApp → Связанные устройства → Привязка устройства → навести камеру на QR.
// 3. После "ПОДКЛЮЧЁН" сессия сохранена в .whatsapp-auth — запускай бэкенд: npm run start:dev.
// ВАЖНО: бэкенд должен быть выключен, пока работает этот скрипт (иначе гонка двух сокетов).
import { rmSync } from 'node:fs'
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from 'baileys'
import pino from 'pino'
import { toString as qrToString, toFile as qrToFile } from 'qrcode'

const AUTH = './.whatsapp-auth'
const PNG = './wa-qr.png'
const MAX_FRESH_RETRIES = 3
const t = () => new Date().toISOString().slice(11, 19)

let freshRetries = 0

function wipeAuth() {
  rmSync(AUTH, { recursive: true, force: true })
}

// Первый запуск — всегда с чистого листа: это инструмент «привязать заново»,
// а несвежие creds.json дают мгновенный 401 ещё до показа QR.
wipeAuth()

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH)
  const { version } = await fetchLatestBaileysVersion()
  console.log(`[${t()}] старт | WA v${version.join('.')} | registered=${state.creds.registered}`)

  const sock = makeWASocket({
    version,
    auth: state,
    browser: Browsers.macOS('Desktop'),
    logger: pino({ level: 'silent' }),
    qrTimeout: 300_000,
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u

    if (qr) {
      const ascii = await qrToString(qr, { type: 'terminal', small: true })
      await qrToFile(PNG, qr, { width: 400, margin: 2 })
      console.log(`\n[${t()}] Сканируй этот QR в WhatsApp (или открой файл ${PNG}):\n`)
      console.log(ascii)
      console.log(`QR также сохранён: ${PNG}\n`)
    }

    if (connection === 'open') {
      console.log(`\n[${t()}] ✅ WhatsApp ПОДКЛЮЧЁН. Сессия сохранена в ${AUTH}.`)
      console.log(`Теперь запусти бэкенд: npm run start:dev\n`)
      setTimeout(() => process.exit(0), 1500)
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode
      if (code === DisconnectReason.restartRequired) {
        console.log(`[${t()}] 515 restartRequired — переподключаюсь для завершения привязки…`)
        start()
      } else if (code === DisconnectReason.loggedOut) {
        // 401 на ещё-не-привязанной сессии = протухшие/отклонённые ключи.
        // Чистим и пробуем заново с новым QR (ограниченное число раз).
        if (freshRetries < MAX_FRESH_RETRIES) {
          freshRetries += 1
          console.log(`[${t()}] 401 — чищу сессию и выпускаю новый QR (попытка ${freshRetries}/${MAX_FRESH_RETRIES})…`)
          wipeAuth()
          start()
        } else {
          console.log(`[${t()}] 401 повторяется ${MAX_FRESH_RETRIES} раза подряд — вероятно временный лимит WhatsApp. Подожди 20–30 мин и запусти скрипт снова.`)
          process.exit(1)
        }
      } else {
        console.log(`[${t()}] соединение закрыто (код ${code}) — переподключаюсь…`)
        start()
      }
    }
  })
}

start()
