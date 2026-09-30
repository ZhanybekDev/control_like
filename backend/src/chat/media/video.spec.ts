import { parseFrameRate, type ProbeResult } from './ffmpeg';
import { fitsAsIs } from './video';

type VideoStream = NonNullable<ProbeResult['video']>;

const PHONE_VIDEO: VideoStream = {
  codec: 'h264',
  width: 1080,
  height: 1920,
  pixelFormat: 'yuv420p',
  frameRate: 30000 / 1001,
};

function phoneClip(
  over: Partial<ProbeResult> = {},
  video: Partial<VideoStream> = {},
): ProbeResult {
  return {
    durationMs: 12_000,
    bitRate: 3_000_000,
    video: { ...PHONE_VIDEO, ...video },
    audio: { codec: 'aac', channels: 2 },
    formatName: 'mov,mp4,m4a,3gp,3g2,mj2',
    ...over,
  };
}

describe('fitsAsIs', () => {
  it('should_keep_a_modest_h264_clip_without_re_encoding', () => {
    expect(fitsAsIs(phoneClip())).toBe(true);
  });

  it('should_keep_a_silent_clip', () => {
    expect(fitsAsIs(phoneClip({ audio: null }))).toBe(true);
  });

  it('should_re_encode_a_heavy_bitrate_even_in_a_playable_format', () => {
    expect(fitsAsIs(phoneClip({ bitRate: 16_000_000 }))).toBe(false);
  });

  it('should_re_encode_4k', () => {
    expect(fitsAsIs(phoneClip({}, { width: 2160, height: 3840 }))).toBe(false);
  });

  it('should_re_encode_60_fps', () => {
    expect(fitsAsIs(phoneClip({}, { frameRate: 60 }))).toBe(false);
  });

  it('should_re_encode_what_safari_cannot_play', () => {
    expect(fitsAsIs(phoneClip({}, { codec: 'hevc' }))).toBe(false);
    expect(fitsAsIs(phoneClip({}, { pixelFormat: 'yuv420p10le' }))).toBe(false);
    expect(fitsAsIs(phoneClip({ audio: { codec: 'opus', channels: 2 } }))).toBe(
      false,
    );
    expect(fitsAsIs(phoneClip({ formatName: 'matroska,webm' }))).toBe(false);
  });

  it('should_re_encode_when_the_bitrate_is_unknown', () => {
    expect(fitsAsIs(phoneClip({ bitRate: null }))).toBe(false);
  });

  it('should_re_encode_a_file_without_video', () => {
    expect(fitsAsIs(phoneClip({ video: null }))).toBe(false);
  });
});

describe('parseFrameRate', () => {
  it('should_read_ntsc_rates_and_reject_empty_ones', () => {
    expect(parseFrameRate('30000/1001')).toBeCloseTo(29.97, 2);
    expect(parseFrameRate('25/1')).toBe(25);
    expect(parseFrameRate('0/0')).toBeNull();
    expect(parseFrameRate(undefined)).toBeNull();
  });
});
