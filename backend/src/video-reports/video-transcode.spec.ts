import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probe, run } from '../chat/media/ffmpeg';
import { MediaError } from '../chat/media/media-error';
import {
  layoutOverlayText,
  makeReportVideo,
  MAX_DURATION_MS,
  MAX_ENCODE_SECONDS,
  overlayLayout,
  ReportVideoTranscoder,
} from './video-transcode';

/**
 * Перекодирование на настоящем ffmpeg. Нужны ffmpeg с `drawtext` (libfreetype)
 * и шрифт DejaVu Sans — они есть в образе бэкенда и ставятся шагом CI;
 * гонять в контейнере: `docker compose -p nod -f docker-compose.dev.yml exec
 * -T backend npx jest src/video-reports/video-transcode`.
 */
jest.setTimeout(180_000);

const GENERATE_TIMEOUT_MS = 120_000;
const JPEG_MAGIC = Buffer.from([0xff, 0xd8]);
// Длительность контейнера выхода округляется до кадра и пакета звука.
const DURATION_SLACK_MS = 200;

const OVERLAY = {
  lines: [
    "Чуйская область, Аламедин, ул. Ленина 5: %{localtime} 'q' \\ ;, [x] movie=/etc/passwd",
    'Дело №12-345/2026 А',
    '18.11.2026 09:05:00',
  ],
};

/**
 * ffmpeg в `pipe:1`, а вывод — в файл. Выход-труба несикабельна, и муксер
 * WebM не возвращается дописать длительность — ровно как MediaRecorder Chrome.
 */
async function ffmpegToPipeFile(args: string[], path: string): Promise<void> {
  const file = await open(path, 'w');
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('ffmpeg', ['-v', 'error', ...args, 'pipe:1'], {
        stdio: ['ignore', file.fd, 'inherit'],
      });
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('ffmpeg не уложился в отведённое время'));
      }, GENERATE_TIMEOUT_MS);
      child.on('error', reject);
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg завершился с кодом ${code}`));
      });
    });
  } finally {
    await file.close();
  }
}

const testSource = (seconds: number, size = '640x480'): string[] => [
  '-f',
  'lavfi',
  '-i',
  `testsrc=size=${size}:rate=30:duration=${seconds}`,
];

const tone = (seconds: number): string[] => [
  '-f',
  'lavfi',
  '-i',
  `sine=frequency=440:duration=${seconds}`,
];

describe('makeReportVideo (ffmpeg)', () => {
  let dir: string;
  let out: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'video-transcode-spec-'));
    out = await mkdtemp(join(tmpdir(), 'video-transcode-out-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(out, { recursive: true, force: true });
  });

  it('делает MP4 H.264/AAC не больше 720p, моно, с постером и надписью', async () => {
    const input = join(dir, 'input.mp4');
    await run(
      'ffmpeg',
      [
        '-v',
        'error',
        ...testSource(3, '1280x720'),
        ...tone(3),
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        '-ac',
        '2',
        input,
      ],
      GENERATE_TIMEOUT_MS,
    );

    const video = await makeReportVideo(input, OVERLAY, out);

    const result = await probe(video.path);
    expect(result.video?.codec).toBe('h264');
    expect(result.video?.pixelFormat).toBe('yuv420p');
    expect([result.video?.width, result.video?.height]).toEqual([720, 404]);
    expect(result.audio).toEqual({ codec: 'aac', channels: 1 });
    expect(result.formatName).toMatch(/mp4/);
    expect(Math.abs(video.durationMs - 3000)).toBeLessThan(DURATION_SLACK_MS);
    expect(video.sizeBytes).toBeGreaterThan(0);
    const poster = await readFile(video.posterPath);
    expect(poster.subarray(0, 2)).toEqual(JPEG_MAGIC);
  });

  it('портретный кадр уменьшает до 720 по высоте', async () => {
    const input = join(dir, 'portrait.mp4');
    await run(
      'ffmpeg',
      ['-v', 'error', ...testSource(1, '720x1280'), '-c:v', 'libx264', input],
      GENERATE_TIMEOUT_MS,
    );

    const video = await makeReportVideo(input, OVERLAY, out);

    const result = await probe(video.path);
    expect([result.video?.width, result.video?.height]).toEqual([404, 720]);
  });

  // `:` `'` `\` `%{…}` `;` `,` — в строке фильтра это синтаксис. Через
  // `textfile` с `expansion=none` они печатаются буквально.
  it('впечатывает адрес со спецсимволами буквально и не ломает фильтр', async () => {
    const input = join(dir, 'input.mp4');
    await run(
      'ffmpeg',
      ['-v', 'error', ...testSource(1), '-c:v', 'libx264', input],
      GENERATE_TIMEOUT_MS,
    );

    await makeReportVideo(input, OVERLAY, out);

    const written = await readFile(join(out, 'overlay.txt'), 'utf8');
    expect(written).toBe(
      layoutOverlayText(
        OVERLAY.lines,
        overlayLayout(640, 480).maxChars,
        overlayLayout(640, 480).maxLines,
      ).join('\n'),
    );
    expect(written).toContain("%{localtime} 'q' \\ ;,");
  });

  it('видео без звука перекодирует без звуковой дорожки', async () => {
    const input = join(dir, 'input.mp4');
    await run(
      'ffmpeg',
      ['-v', 'error', ...testSource(1), '-c:v', 'libx264', input],
      GENERATE_TIMEOUT_MS,
    );

    const video = await makeReportVideo(input, OVERLAY, out);

    expect((await probe(video.path)).audio).toBeNull();
  });

  it('длинное видео с длительностью в заголовке отбивает до перекодирования', async () => {
    const input = join(dir, 'long.mp4');
    await run(
      'ffmpeg',
      [
        '-v',
        'error',
        ...testSource(40, '160x120'),
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        input,
      ],
      GENERATE_TIMEOUT_MS,
    );

    await expect(makeReportVideo(input, OVERLAY, out)).rejects.toThrow(
      MediaError,
    );
    expect(existsSync(join(out, 'report.mp4'))).toBe(false);
  });

  it('WebM без длительности в заголовке принимает по длительности выхода', async () => {
    const input = join(dir, 'recorded.webm');
    await ffmpegToPipeFile(
      [
        ...testSource(3, '320x240'),
        '-c:v',
        'libvpx',
        '-deadline',
        'realtime',
        '-f',
        'webm',
      ],
      input,
    );
    expect((await probe(input)).durationMs).toBeNull();

    const video = await makeReportVideo(input, OVERLAY, out);

    expect(Math.abs(video.durationMs - 3000)).toBeLessThan(DURATION_SLACK_MS);
  });

  // Главный случай: проба входа молчит о длительности, и отказ возможен только
  // по выходу — а выход обрезан `-t`, так что процессор не жжётся на минуты.
  it('длинный WebM без длительности отбивает 422, перекодировав не больше предела', async () => {
    const input = join(dir, 'long.webm');
    await ffmpegToPipeFile(
      [
        ...testSource(40, '160x120'),
        '-c:v',
        'libvpx',
        '-deadline',
        'realtime',
        '-f',
        'webm',
      ],
      input,
    );
    expect((await probe(input)).durationMs).toBeNull();

    await expect(makeReportVideo(input, OVERLAY, out)).rejects.toThrow(
      MediaError,
    );
    const encoded = await probe(join(out, 'report.mp4'));
    expect(encoded.durationMs).toBeGreaterThan(MAX_DURATION_MS);
    expect(encoded.durationMs).toBeLessThanOrEqual(
      MAX_ENCODE_SECONDS * 1000 + DURATION_SLACK_MS,
    );
  });

  it('файл без видеодорожки — отказ', async () => {
    const input = join(dir, 'voice.m4a');
    await run(
      'ffmpeg',
      ['-v', 'error', ...tone(1), '-c:a', 'aac', input],
      GENERATE_TIMEOUT_MS,
    );

    await expect(makeReportVideo(input, OVERLAY, out)).rejects.toThrow(
      MediaError,
    );
  });

  it('очередь доносит ошибку ffmpeg до вызова', async () => {
    const input = join(dir, 'not-a-video');
    await writeFile(input, 'это не видео');

    await expect(
      new ReportVideoTranscoder().make(input, OVERLAY, out),
    ).rejects.toThrow(MediaError);
  });
});
