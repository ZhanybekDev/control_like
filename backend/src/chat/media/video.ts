import { join } from 'node:path';
import {
  probe,
  run,
  UNTRUSTED_INPUT_OPTIONS,
  type ProbeResult,
} from './ffmpeg';
import { VIDEO_EXTENSION } from './formats';
import { MediaError } from './media-error';

// 1080p: больше на экране телефона и ноутбука не видно, а 4K с телефона
// весит вчетверо.
const VIDEO_MAX_EDGE = 1920;
const VIDEO_MAX_FPS = 30;
// У телефонной съёмки частота плавает, и средняя выходит 30.02: это те же 30.
const FPS_TOLERANCE = 0.5;
// Качество x264: меньше — лучше. 25 чуть экономнее умолчания 23, в чате
// разницы не видно, а файл примерно на треть меньше.
const VIDEO_CRF = '25';
const VIDEO_PRESET = 'medium';
// Потолок битрейта: на шумных и быстрых сценах один CRF раздул бы файл.
const VIDEO_MAXRATE = '4M';
const VIDEO_BUFSIZE = '8M';
const AUDIO_BITRATE = '128k';
const AUDIO_MAX_CHANNELS = 2;
// Видео, которое уже укладывается в рамки, только перепаковывается: без
// потерь и за секунды.
const KEEP_MAX_BITRATE = 4_500_000;

const POSTER_WIDTH = 720;
const POSTER_AT_SECONDS = 0.5;
const POSTER_TIMEOUT_MS = 60_000;
// 200 МБ видео на пресете medium — минуты; полчаса — это уже зависание, а не
// долгий файл.
const VIDEO_TIMEOUT_MS = 30 * 60_000;

export interface MadeVideo {
  path: string;
  posterPath: string;
  width: number;
  height: number;
  durationMs: number | null;
}

/**
 * Можно ли хранить видео как есть. Нужен H.264 8 бит с AAC в MP4 — иначе его
 * не сыграют Safari и Telegram WebView — и размер, частота и битрейт в
 * пределах того, во что видео пережималось бы.
 */
export function fitsAsIs(source: ProbeResult): boolean {
  const { video, audio } = source;
  if (!video) return false;
  const audioFits =
    audio === null ||
    (audio.codec === 'aac' &&
      audio.channels !== null &&
      audio.channels <= AUDIO_MAX_CHANNELS);
  return (
    video.codec === 'h264' &&
    video.pixelFormat === 'yuv420p' &&
    audioFits &&
    /mp4|mov/.test(source.formatName) &&
    Math.max(video.width, video.height) <= VIDEO_MAX_EDGE &&
    video.frameRate !== null &&
    video.frameRate <= VIDEO_MAX_FPS + FPS_TOLERANCE &&
    source.bitRate !== null &&
    source.bitRate <= KEEP_MAX_BITRATE
  );
}

/**
 * Видео для хранения: H.264/AAC в MP4 с `+faststart` (иначе оно не начнёт
 * играть, пока не скачается целиком), не больше 1080p и 30 кадров в секунду,
 * плюс постер. Метаданные файла — GPS, модель телефона, дата — не переносятся.
 */
export async function makeVideo(
  input: string,
  dir: string,
): Promise<MadeVideo> {
  let source: ProbeResult;
  try {
    source = await probe(input);
  } catch (error) {
    throw new MediaError('Это не видео или файл повреждён', { cause: error });
  }
  if (!source.video) throw new MediaError('В файле нет видеодорожки');

  const path = join(dir, `video${VIDEO_EXTENSION}`);
  const encode = fitsAsIs(source) ? remuxArgs() : transcodeArgs(source);
  await run(
    'ffmpeg',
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
      ...encode,
      '-movflags',
      '+faststart',
      path,
    ],
    VIDEO_TIMEOUT_MS,
  );

  const result = await probe(path);
  if (!result.video) {
    throw new MediaError('После перекодирования в файле нет видео');
  }
  const durationMs = result.durationMs ?? source.durationMs;

  const posterPath = join(dir, 'poster.jpg');
  const seekTo =
    durationMs !== null ? Math.min(POSTER_AT_SECONDS, durationMs / 2000) : 0;
  await run(
    'ffmpeg',
    [
      '-y',
      '-ss',
      String(seekTo),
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
    width: result.video.width,
    height: result.video.height,
    durationMs,
  };
}

function remuxArgs(): string[] {
  return ['-c', 'copy'];
}

function transcodeArgs(source: ProbeResult): string[] {
  const channels = Math.min(
    source.audio?.channels ?? AUDIO_MAX_CHANNELS,
    AUDIO_MAX_CHANNELS,
  );
  return [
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
    '-vf',
    `scale='min(${VIDEO_MAX_EDGE},iw)':'min(${VIDEO_MAX_EDGE},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
    '-fpsmax',
    String(VIDEO_MAX_FPS),
    '-c:a',
    'aac',
    '-b:a',
    AUDIO_BITRATE,
    '-ac',
    String(channels),
  ];
}
