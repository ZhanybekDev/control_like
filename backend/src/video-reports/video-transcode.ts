import { Injectable, Logger } from '@nestjs/common';
import { stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  probe,
  run,
  UNTRUSTED_INPUT_OPTIONS,
  type ProbeResult,
} from '../chat/media/ffmpeg';
import { MediaError, MediaTimeoutError } from '../chat/media/media-error';
import { WorkQueue } from '../chat/media/work-queue';
import * as texts from './video-reports.texts';

// Видеоотчёт длиннее 30 секунд не снимается: интерфейс останавливает запись
// сам. Секунда запаса — на округление контейнера.
export const MAX_DURATION_MS = 31_000;
const MAX_DURATION_SECONDS = 30;

// Предел длины выхода. WebM из Chrome пишется без длительности в заголовке, и
// отказать по пробе входа нельзя: без `-t` 40 МБ при низком битрейте
// перекодировались бы минуты ради заведомо отвергаемого файла.
export const MAX_ENCODE_SECONDS = 32;

// Шрифт с кириллицей. Пакет `fonts-dejavu-core` ставится в образ явно.
const FONT_FILE = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';

// 720 по длинной стороне: на экране телефона руководителя этого хватает, а
// 30 секунд укладываются в 3–5 МБ.
const MAX_EDGE = 720;

// Надпись. Шрифт — от длинной стороны кадра, чтобы альбомный и портретный
// ролик читались одинаково (≈23 px при 720); ширина строки — от ширины
// кадра. Средняя ширина знака DejaVu Sans на кириллице — около 0,58 em, 0,62
// — с запасом на широкие Ш, Щ, Ж и заглавные.
const OVERLAY_FONT_DIVISOR = 32;
const GLYPH_ADVANCE_EM = 0.62;
const BOX_BORDER_PER_FONT = 1 / 3;
const MARGIN_PER_FONT = 0.6;
const LINE_SPACING_PER_FONT = 0.25;
const BOX_COLOR = 'black@0.55';
// Предел строк плашки: больше шести в портрете и четырёх в альбоме она
// закрывает половину кадра. Адрес обрезается многоточием, дело и время
// остаются целиком.
export const PORTRAIT_OVERLAY_LINES = 6;
export const LANDSCAPE_OVERLAY_LINES = 4;
const ELLIPSIS = '…';

const MAX_FPS = 30;
const VIDEO_PRESET = 'veryfast';
const VIDEO_CRF = '28';
const VIDEO_MAXRATE = '1200k';
const VIDEO_BUFSIZE = '2400k';
const AUDIO_BITRATE = '64k';
const AUDIO_CHANNELS = '1';

const POSTER_WIDTH = 720;
const POSTER_AT_SECONDS = 0.5;

// Вход не больше 40 МБ и выход не длиннее 32 секунд — на `veryfast` это
// секунды. Три минуты — уже зависание.
const ENCODE_TIMEOUT_MS = 3 * 60_000;
const POSTER_TIMEOUT_MS = 60_000;

// Перекодирование съедает процессор целиком: два одновременных — предел,
// третий запрос ждёт в очереди.
const TRANSCODE_CONCURRENCY = 2;

// В строку фильтра попадают только серверные пути. Проверка — страховка от
// окружения с необычным TMPDIR: двоеточие или кавычка в пути сломали бы
// фильтрграф так же, как пользовательский текст.
const SAFE_FILTER_PATH = /^[\w/.-]+$/;

const logger = new Logger('ReportVideo');

export interface ReportVideo {
  path: string;
  posterPath: string;
  durationMs: number;
  sizeBytes: number;
}

export interface Overlay {
  lines: string[];
}

/** Размеры выхода и надписи на нём, в пикселях. */
export interface OverlayLayout {
  width: number;
  height: number;
  fontSize: number;
  /** Сколько знаков помещается в строку плашки. */
  maxChars: number;
  /** Сколько строк плашки допустимо в кадре такой ориентации. */
  maxLines: number;
  lineSpacing: number;
  boxBorder: number;
  /** Отступ текста от края кадра — с учётом плашки вокруг него. */
  inset: number;
}

/**
 * Раскладка надписи для кадра с такими размерами (уже с учётом поворота:
 * `probe` его применяет, а ffmpeg поворачивает кадр до фильтров).
 *
 * Выход — 720 по длинной стороне, меньшее не растягивается; стороны чётные,
 * как требует yuv420p.
 */
export function overlayLayout(
  sourceWidth: number,
  sourceHeight: number,
): OverlayLayout {
  const fit = Math.min(1, MAX_EDGE / Math.max(sourceWidth, sourceHeight));
  const width = evenAtLeastTwo(sourceWidth * fit);
  const height = evenAtLeastTwo(sourceHeight * fit);
  const fontSize = Math.max(
    1,
    Math.round(Math.max(width, height) / OVERLAY_FONT_DIVISOR),
  );
  const boxBorder = Math.round(fontSize * BOX_BORDER_PER_FONT);
  const inset = Math.round(fontSize * MARGIN_PER_FONT) + boxBorder;
  return {
    width,
    height,
    fontSize,
    maxChars: Math.max(
      1,
      Math.floor((width - 2 * inset) / (fontSize * GLYPH_ADVANCE_EM)),
    ),
    maxLines: width > height ? LANDSCAPE_OVERLAY_LINES : PORTRAIT_OVERLAY_LINES,
    lineSpacing: Math.round(fontSize * LINE_SPACING_PER_FONT),
    boxBorder,
    inset,
  };
}

function evenAtLeastTwo(value: number): number {
  return Math.max(2, 2 * Math.floor(value / 2));
}

/**
 * Видеоотчёт для хранения: H.264/AAC в MP4 с `+faststart`, не больше 720p и
 * 30 кадров в секунду, моно-звук, впечатанные адрес, дело и время, плюс
 * постер.
 *
 * Текст надписи идёт только через `textfile` с `expansion=none`: адрес и номер
 * дела — пользовательский ввод, и `:` `'` `\` `,` `;` `%{…}` в строке фильтра
 * ломали бы фильтрграф или расширялись бы (вплоть до `movie=` с чтением
 * файлов сервера).
 *
 * Ошибки: отказ по содержимому — `MediaError` с текстом для человека (без
 * stderr ffmpeg и серверных путей — они уходят в лог); зависший ffmpeg —
 * обычная ошибка: это сбой сервера, а не плохой файл.
 */
export async function makeReportVideo(
  input: string,
  overlay: Overlay,
  outDir: string,
): Promise<ReportVideo> {
  let source: ProbeResult;
  try {
    source = await probe(input);
  } catch (error) {
    // Зависший или незапустившийся ffprobe — сбой сервера, файл ни при чём.
    if (error instanceof MediaTimeoutError || !(error instanceof MediaError)) {
      throw serverFailure('проба входа', error);
    }
    throw new MediaError(texts.NOT_A_VIDEO_FILE, { cause: error });
  }
  if (!source.video) throw new MediaError(texts.NO_VIDEO_TRACK);
  if (source.durationMs !== null && source.durationMs > MAX_DURATION_MS) {
    throw new MediaError(texts.tooLong(MAX_DURATION_SECONDS));
  }

  const textPath = join(outDir, 'overlay.txt');
  const path = join(outDir, 'report.mp4');
  const posterPath = join(outDir, 'poster.jpg');
  for (const serverPath of [textPath, path, posterPath]) {
    if (!SAFE_FILTER_PATH.test(serverPath)) {
      throw new Error(
        `Временный путь не годится для фильтра ffmpeg: ${serverPath}`,
      );
    }
  }
  const layout = overlayLayout(source.video.width, source.video.height);
  await writeFile(
    textPath,
    layoutOverlayText(overlay.lines, layout.maxChars, layout.maxLines).join(
      '\n',
    ),
    'utf8',
  );

  await ffmpegStep(
    'перекодирование',
    [
      '-y',
      ...UNTRUSTED_INPUT_OPTIONS,
      '-i',
      input,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-map_metadata',
      '-1',
      '-t',
      String(MAX_ENCODE_SECONDS),
      '-vf',
      videoFilter(textPath, layout),
      '-c:v',
      'libx264',
      '-preset',
      VIDEO_PRESET,
      '-crf',
      VIDEO_CRF,
      '-maxrate',
      VIDEO_MAXRATE,
      '-bufsize',
      VIDEO_BUFSIZE,
      '-pix_fmt',
      'yuv420p',
      '-fpsmax',
      String(MAX_FPS),
      '-c:a',
      'aac',
      '-b:a',
      AUDIO_BITRATE,
      '-ac',
      AUDIO_CHANNELS,
      '-movflags',
      '+faststart',
      path,
    ],
    ENCODE_TIMEOUT_MS,
  );

  // Окончательная проверка — по выходу: у WebM без длительности в заголовке
  // проба входа ничего не сказала. Выход длиннее предела значит, что запись
  // упёрлась в `-t`; неизвестная длительность — тоже отказ, а не пропуск.
  let result: ProbeResult;
  try {
    result = await probe(path);
  } catch (error) {
    throw transcodeFailure('проба результата', error);
  }
  if (!result.video) throw new MediaError(texts.NO_VIDEO_TRACK);
  if (result.durationMs === null) {
    throw new MediaError(texts.DURATION_UNKNOWN);
  }
  if (result.durationMs > MAX_DURATION_MS) {
    throw new MediaError(texts.tooLong(MAX_DURATION_SECONDS));
  }

  await ffmpegStep(
    'постер',
    [
      '-y',
      '-ss',
      String(Math.min(POSTER_AT_SECONDS, result.durationMs / 2000)),
      '-i',
      path,
      '-frames:v',
      '1',
      '-vf',
      `scale='min(${POSTER_WIDTH},iw)':-2`,
      '-q:v',
      '3',
      posterPath,
    ],
    POSTER_TIMEOUT_MS,
  );

  return {
    path,
    posterPath,
    durationMs: result.durationMs,
    sizeBytes: (await stat(path)).size,
  };
}

/**
 * Масштаб к посчитанным размерам и надпись на полупрозрачной плашке внизу
 * кадра. Все величины — числами из `overlayLayout`; `h` и `th` — высоты кадра
 * и текста, их знает только ffmpeg.
 */
function videoFilter(textPath: string, layout: OverlayLayout): string {
  const drawtext = [
    `fontfile=${FONT_FILE}`,
    `textfile=${textPath}`,
    'expansion=none',
    'fontcolor=white',
    `fontsize=${layout.fontSize}`,
    `line_spacing=${layout.lineSpacing}`,
    'box=1',
    `boxcolor=${BOX_COLOR}`,
    `boxborderw=${layout.boxBorder}`,
    `x=${layout.inset}`,
    `y=h-th-${layout.inset}`,
  ].join(':');
  return `scale=${layout.width}:${layout.height},setsar=1,drawtext=${drawtext}`;
}

/**
 * Строки надписи: перенос по словам под ширину кадра и не больше
 * `maxLines` строк. Лишнее срезается с первых строк (адрес) — последняя
 * (время старта) остаётся целиком, обрезанная строка кончается многоточием.
 */
export function layoutOverlayText(
  lines: string[],
  maxChars: number,
  maxLines: number,
): string[] {
  const blocks = lines
    .map((line) => wrapLine(line, maxChars))
    .filter((block) => block.length > 0);
  let excess = blocks.reduce((sum, block) => sum + block.length, 0) - maxLines;
  for (let index = 0; excess > 0 && index < blocks.length - 1; index += 1) {
    const cut = Math.min(excess, blocks[index].length - 1);
    if (cut > 0) {
      const kept = blocks[index].slice(0, blocks[index].length - cut);
      kept[kept.length - 1] = withEllipsis(kept[kept.length - 1], maxChars);
      blocks[index] = kept;
      excess -= cut;
    }
  }
  const flat = blocks.flat();
  if (flat.length <= maxLines) return flat;
  // Кадр настолько узкий, что и по строке на блок не помещается: режем хвост.
  const head = flat.slice(0, maxLines);
  head[maxLines - 1] = withEllipsis(head[maxLines - 1], maxChars);
  return head;
}

/**
 * Перенос одной строки по словам: ffmpeg сам не переносит, и длинный адрес
 * ушёл бы за край. Слово длиннее строки режется.
 */
function wrapLine(line: string, maxChars: number): string[] {
  const wrapped: string[] = [];
  let current = '';
  for (const word of line.split(/\s+/).filter((item) => item !== '')) {
    for (const piece of chunk(word, maxChars)) {
      if (current === '') current = piece;
      else if ([...current].length + 1 + [...piece].length <= maxChars) {
        current = `${current} ${piece}`;
      } else {
        wrapped.push(current);
        current = piece;
      }
    }
  }
  if (current !== '') wrapped.push(current);
  return wrapped;
}

function withEllipsis(line: string, maxChars: number): string {
  const characters = [...line];
  return characters.length < maxChars
    ? `${line}${ELLIPSIS}`
    : `${characters.slice(0, Math.max(0, maxChars - 1)).join('')}${ELLIPSIS}`;
}

function chunk(word: string, size: number): string[] {
  const characters = [...word];
  const pieces: string[] = [];
  for (let start = 0; start < characters.length; start += size) {
    pieces.push(characters.slice(start, start + size).join(''));
  }
  return pieces;
}

async function ffmpegStep(
  step: string,
  args: string[],
  timeoutMs: number,
): Promise<void> {
  try {
    await run('ffmpeg', args, timeoutMs);
  } catch (error) {
    throw transcodeFailure(step, error);
  }
}

/**
 * Ошибка шага ffmpeg для запроса. Подробности (stderr, пути временной папки,
 * версии кодеков) — только в лог: человеку они ничего не скажут, а наружу
 * отдавать устройство сервера незачем.
 *
 * Отказ ffmpeg на файле — `MediaError` с постоянным текстом (422). Таймаут и
 * незапустившийся процесс — сбой сервера (500), файл тут ни при чём.
 */
function transcodeFailure(step: string, error: unknown): Error {
  if (error instanceof MediaTimeoutError || !(error instanceof MediaError)) {
    return serverFailure(step, error);
  }
  logger.warn(`ffmpeg (${step}) отказал на файле: ${error.message}`);
  return new MediaError(texts.TRANSCODE_FAILED, { cause: error });
}

function serverFailure(step: string, error: unknown): Error {
  const detail = error instanceof Error ? error.message : String(error);
  logger.error(`ffmpeg (${step}) сорвался: ${detail}`);
  return new Error(`Обработка видеоотчёта (${step}) сорвалась`, {
    cause: error,
  });
}

/**
 * Перекодирование через общую очередь видеоотчётов.
 *
 * `WorkQueue.push` результата не возвращает, поэтому задача сама разрешает
 * обещание: ошибка ffmpeg доходит до запроса, а не теряется в очереди.
 */
@Injectable()
export class ReportVideoTranscoder {
  private readonly queue = new WorkQueue(TRANSCODE_CONCURRENCY);

  make(input: string, overlay: Overlay, outDir: string): Promise<ReportVideo> {
    return new Promise((resolve, reject) => {
      this.queue.push(() =>
        makeReportVideo(input, overlay, outDir).then(resolve, reject),
      );
    });
  }
}
