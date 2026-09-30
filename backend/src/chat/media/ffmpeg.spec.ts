import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { probe, UNTRUSTED_INPUT_OPTIONS } from './ffmpeg';
import { makeVideo } from './video';

jest.mock('node:child_process', () => ({ spawn: jest.fn() }));

const spawnMock = spawn as jest.MockedFunction<typeof spawn>;

/** Процесс, который сразу печатает `stdout` и завершается с кодом 0. */
function finishedProcess(stdout: string): ReturnType<typeof spawn> {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    kill: jest.Mock;
  };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = jest.fn();
  setImmediate(() => {
    child.stdout.emit('data', Buffer.from(stdout));
    child.emit('close', 0);
  });
  return child as unknown as ReturnType<typeof spawn>;
}

describe('UNTRUSTED_INPUT_OPTIONS', () => {
  it('should_allow_only_the_local_file_protocol', () => {
    const at = UNTRUSTED_INPUT_OPTIONS.indexOf('-protocol_whitelist');
    expect(UNTRUSTED_INPUT_OPTIONS[at + 1]).toBe('file');
  });

  it('should_not_allow_playlist_demuxers_that_follow_links', () => {
    const at = UNTRUSTED_INPUT_OPTIONS.indexOf('-format_whitelist');
    const formats = UNTRUSTED_INPUT_OPTIONS[at + 1].split(',');
    expect(formats).toEqual(expect.arrayContaining(['mov', 'matroska']));
    for (const playlist of ['hls', 'applehttp', 'concat', 'dash']) {
      expect(formats).not.toContain(playlist);
    }
  });
});

describe('probe', () => {
  afterEach(() => spawnMock.mockReset());

  it('should_pass_the_whitelists_to_ffprobe_before_the_file', async () => {
    spawnMock.mockImplementation(() =>
      finishedProcess(JSON.stringify({ format: {}, streams: [] })),
    );

    await probe('/tmp/upload.bin');

    const [command, args] = spawnMock.mock.calls[0];
    expect(command).toBe('ffprobe');
    const fileAt = args.indexOf('/tmp/upload.bin');
    const optionsAt = args.indexOf('-protocol_whitelist');
    expect(optionsAt).toBeGreaterThan(-1);
    expect(optionsAt).toBeLessThan(fileAt);
    expect(args).toEqual(expect.arrayContaining([...UNTRUSTED_INPUT_OPTIONS]));
  });
});

describe('makeVideo', () => {
  afterEach(() => spawnMock.mockReset());

  it('should_open_the_uploaded_file_with_the_whitelists', async () => {
    const clip = JSON.stringify({
      format: { duration: '1', format_name: 'matroska,webm', bit_rate: '1' },
      streams: [
        {
          codec_type: 'video',
          codec_name: 'vp9',
          width: 320,
          height: 240,
          avg_frame_rate: '30/1',
        },
      ],
    });
    spawnMock.mockImplementation((command) =>
      finishedProcess(command === 'ffprobe' ? clip : ''),
    );

    await makeVideo('/tmp/upload.bin', '/tmp/work');

    const encode = spawnMock.mock.calls.find(
      ([command, args]) =>
        command === 'ffmpeg' && args.includes('/tmp/upload.bin'),
    );
    expect(encode).toBeDefined();
    const args = encode![1];
    expect(args.indexOf('-protocol_whitelist')).toBeLessThan(
      args.indexOf('-i'),
    );
    expect(args).toEqual(expect.arrayContaining([...UNTRUSTED_INPUT_OPTIONS]));
  });
});
