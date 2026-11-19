import { spawn } from 'node:child_process';
import { MediaError, MediaTimeoutError } from './media-error';

// Хвоста stderr хватает, чтобы понять причину в логе, и не больше: ffmpeg
// печатает прогресс строкой на каждый кадр.
const STDERR_TAIL_CHARS = 2000;

/**
 * Запуск ffmpeg/ffprobe из PATH (в образе бэкенда — пакет `ffmpeg`, локально —
 * brew). Процесс убивается по таймауту: зависший перекодировщик держал бы
 * очередь обработки, и остальные файлы треда стояли бы вместе с ним.
 */
export function run(
  command: 'ffmpeg' | 'ffprobe',
  args: string[],
  timeoutMs: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-STDERR_TAIL_CHARS);
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(
        new MediaTimeoutError(`${command} не уложился в ${timeoutMs / 1000} с`),
      );
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new Error(`${command} не запустился: ${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else
        reject(
          new MediaError(
            `${command} завершился с кодом ${code}: ${stderr.trim()}`,
          ),
        );
    });
  });
}

export interface ProbeResult {
  durationMs: number | null;
  /** Общий битрейт файла, бит/с. */
  bitRate: number | null;
  video: {
    codec: string;
    width: number;
    height: number;
    pixelFormat: string | null;
    frameRate: number | null;
  } | null;
  audio: { codec: string; channels: number | null } | null;
  formatName: string;
}

interface FfprobeJson {
  format?: { duration?: string; format_name?: string; bit_rate?: string };
  streams?: {
    codec_type?: string;
    codec_name?: string;
    width?: number;
    height?: number;
    pix_fmt?: string;
    avg_frame_rate?: string;
    channels?: number;
    side_data_list?: { rotation?: number }[];
    tags?: { rotate?: string };
  }[];
}

const PROBE_TIMEOUT_MS = 60_000;

/**
 * Входные опции для файла, пришедшего от пользователя. Демультиплексор ffmpeg
 * выбирается по содержимому, а не по MIME: плейлист HLS с `video/*` в заголовке
 * заставил бы ffmpeg читать локальные файлы сервера или ходить по сети (в том
 * числе во внутренний MinIO) и вернуть прочитанное загрузившему как видео.
 * Поэтому — только протокол `file` и только контейнеры, в которых снимают и
 * пересылают видео.
 */
export const UNTRUSTED_INPUT_OPTIONS: readonly string[] = [
  '-protocol_whitelist',
  'file',
  '-format_whitelist',
  'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,flv,asf,ogg',
];

export async function probe(path: string): Promise<ProbeResult> {
  const output = await run(
    'ffprobe',
    [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      ...UNTRUSTED_INPUT_OPTIONS,
      path,
    ],
    PROBE_TIMEOUT_MS,
  );
  const json = JSON.parse(output) as FfprobeJson;
  const streams = json.streams ?? [];
  const video = streams.find((stream) => stream.codec_type === 'video');
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  const seconds = Number(json.format?.duration);
  const bitRate = Number(json.format?.bit_rate);

  let size: { width: number; height: number } | null = null;
  if (video?.width && video.height) {
    // Телефон пишет портретное видео альбомным кадром с поворотом в
    // метаданных — показывать его нужно уже повёрнутым.
    const rotation = Math.abs(
      video.side_data_list?.find((data) => data.rotation !== undefined)
        ?.rotation ?? Number(video.tags?.rotate ?? 0),
    );
    size =
      rotation % 180 === 90
        ? { width: video.height, height: video.width }
        : { width: video.width, height: video.height };
  }

  return {
    durationMs: Number.isFinite(seconds) ? Math.round(seconds * 1000) : null,
    bitRate: Number.isFinite(bitRate) && bitRate > 0 ? bitRate : null,
    video:
      video && size
        ? {
            codec: video.codec_name ?? '',
            ...size,
            pixelFormat: video.pix_fmt ?? null,
            frameRate: parseFrameRate(video.avg_frame_rate),
          }
        : null,
    audio: audio
      ? { codec: audio.codec_name ?? '', channels: audio.channels ?? null }
      : null,
    formatName: json.format?.format_name ?? '',
  };
}

/** «30000/1001» → 29.97; «0/0» у потоков без частоты → null. */
export function parseFrameRate(value: string | undefined): number | null {
  if (!value) return null;
  const [numerator, denominator] = value.split('/').map(Number);
  if (!numerator || !denominator) return null;
  return numerator / denominator;
}
