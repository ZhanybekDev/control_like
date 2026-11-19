# Research — video-reports

**Timestamp:** 2026-11-18
**Task classification:** new-feature (запись видео в браузере, обработка видео, хранение)
**Research triggered:** yes

## Summary

Запись в браузере — `getUserMedia` + `MediaRecorder` с выбором контейнера по `isTypeSupported`: Safari (iOS ≥ 14.5) пишет только MP4 H.264/AAC, Chrome — WebM (VP8/VP9), на части платформ и MP4. Единый воспроизводимый результат даёт только серверное перекодирование в H.264/AAC MP4. Надпись поверх кадра надёжнее впечатывать на сервере (`ffmpeg drawtext`), а не через `canvas.captureStream()`: на iOS у связки canvas → MediaRecorder история пустых кадров и регрессий.

## Current best practices (2026)

- Выбор mimeType рантайм-проверкой `MediaRecorder.isTypeSupported` по списку кандидатов, проверка фактического `blob.type` после записи (MDN, W3C webrtc-logs 2025).
- Не доверять клиентскому контейнеру: перекодировать на сервере в H.264 yuv420p + AAC, `+faststart` — играет в Safari, Chrome, Telegram WebView (так уже делает чат проекта, `chat/media/video.ts`).
- Время события фиксировать сервером, не клиентом.

## Ready-made solutions

### ffmpeg (уже в образе бэкенда, `drawtext` с libfreetype есть)
- **Fit:** high — перекодирование + впечатывание текста одной командой. Шрифт с кириллицей: DejaVu Sans (`/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf`, пакет `fonts-dejavu-core`).

### RecordRTC / react-media-recorder (npm)
- **Fit:** low — обёртки над тем же MediaRecorder; выбор mime и автостоп по 30 с — десяток строк, зависимость не окупается.

### canvas.captureStream + MediaRecorder (оверлей на клиенте)
- **Fit:** low — нестабильно на iOS (WebKit bugs 229611, 290002), плюс поворот фронтальной камеры на iOS 26.

## Common pitfalls

- Safari: `new MediaRecorder(stream, {mimeType: 'video/webm'})` бросает NotSupportedError → только через `isTypeSupported`.
- `isTypeSupported('video/webm;codecs=avc1')` в Chrome даёт Matroska, а не WebM → сервер должен принимать по пробе ffprobe, не по mime.
- Ориентация видео с телефона: ffmpeg по умолчанию применяет rotate-метаданные при перекодировании (autorotate) — не отключать.
- Длинные/тяжёлые файлы: держать лимит размера и длительности на сервере (проба `ffprobe`).

## Existing code in project

- `backend/src/chat/media/ffmpeg.ts` — `run`, `probe`, `UNTRUSTED_INPUT_OPTIONS` (безопасный запуск ffmpeg на недоверенном входе).
- `backend/src/chat/media/work-queue.ts` — ограничение параллельных перекодирований.
- `backend/src/storage/storage.service.ts` — MinIO: `putFile`, `get` с Range, `deleteMany`.
- `backend/src/chat/chat-upload.controller.ts` — отдача видео потоком с Range, заголовки безопасности.
- `backend/src/auth/permissions.ts` — каталог прав; матрица ролей рисуется с сервера.
- `frontend/src/entities/chat/ui/video-player.tsx` — плеер (Media Chrome).

## Recommendation

**Подход:** клиент пишет сырое видео камеры (без файлового поля, автостоп 30 с), сервер по «сессии записи» (время старта — серверное) принимает файл, пробует ffprobe, перекодирует в MP4 720p CRF 28 + AAC 64k с впечатанными адресом, делом и временем, кладёт в MinIO. Отдача — потоком с Range через бэкенд.

**Не делаем:** оверлей на canvas в браузере; сторонние обёртки над MediaRecorder; presigned-ссылки MinIO.

## Sources

- https://webkit.org/blog/11353/mediarecorder-api/
- https://bugs.webkit.org/show_bug.cgi?id=229611
- https://bugs.webkit.org/show_bug.cgi?id=290002
- https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static
- https://lists.w3.org/Archives/Public/public-webrtc-logs/2025Jul/0111.html
- https://groups.google.com/a/chromium.org/g/blink-dev/c/p1OMVj1FrMI
- https://developer.apple.com/forums/thread/844826
