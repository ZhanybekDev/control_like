import type { IncomingMessage } from 'node:http';
import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';
import { allowSameOriginHandshake, ChatIoAdapter } from './io-adapter';

function handshake(headers: Record<string, string>): boolean {
  let allowed: boolean | undefined;
  allowSameOriginHandshake(
    { headers: { host: 'ssi-dev.com', ...headers } } as IncomingMessage,
    (_error, success) => {
      allowed = success;
    },
  );
  if (allowed === undefined) throw new Error('callback не вызван');
  return allowed;
}

describe('allowSameOriginHandshake', () => {
  it('should_refuse_a_socket_opened_by_another_site', () => {
    expect(
      handshake({
        'sec-fetch-site': 'cross-site',
        origin: 'https://evil.example',
      }),
    ).toBe(false);
  });

  it('should_refuse_an_old_browser_with_a_foreign_origin', () => {
    expect(handshake({ origin: 'https://evil.example' })).toBe(false);
  });

  it('should_accept_our_own_page', () => {
    expect(
      handshake({
        'sec-fetch-site': 'same-origin',
        origin: 'https://ssi-dev.com',
      }),
    ).toBe(true);
  });
});

describe('ChatIoAdapter', () => {
  afterEach(() => jest.restoreAllMocks());

  // Функция проверки без подключения к серверу защищала бы только тесты.
  it('should_hand_the_origin_check_to_the_socket_server', () => {
    const create = jest
      .spyOn(IoAdapter.prototype, 'createIOServer')
      .mockImplementation(
        (_port: number, options?: ServerOptions) => options as never,
      );

    new ChatIoAdapter({} as INestApplicationContext).createIOServer(0, {
      path: '/other',
    } as ServerOptions);

    const options = create.mock.calls[0][1] as Partial<ServerOptions>;
    expect(options.allowRequest).toBe(allowSameOriginHandshake);
    expect(options.path).toBe('/socket.io');
  });
});
