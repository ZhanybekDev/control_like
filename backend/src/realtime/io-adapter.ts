import type { IncomingMessage } from 'node:http';
import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';
import { isCrossOriginHeaders } from '../common/cross-origin-protection';

/**
 * Пускать ли рукопожатие. engine.io спрашивает об этом на запросе, который
 * открывает соединение, — это GET, и межсайтовая кука Mini App придёт с ним с
 * любой страницы, поэтому проверка не смотрит на метод. Дальнейшие запросы
 * идут с секретным `sid` этого соединения. CORS тут не помогает: на WebSocket
 * он не действует.
 */
export function allowSameOriginHandshake(
  request: IncomingMessage,
  callback: (error: string | null | undefined, success: boolean) => void,
): void {
  callback(null, !isCrossOriginHeaders(request.headers));
}

/**
 * Единственное место, где решается, как socket.io раздаёт события между
 * процессами.
 *
 * Сейчас процесс один, и встроенный адаптер в памяти — ровно то, что нужно:
 * комнаты `user:*` и `cab:*` живут в этом же процессе. Когда инстансов станет
 * больше, сюда подключается `@socket.io/redis-adapter` (`server.adapter(...)`),
 * и больше ничего в коде не меняется: сервисы шлют события через
 * `RealtimeService`, не зная, сколько процессов их разнесут.
 */
export class ChatIoAdapter extends IoAdapter {
  constructor(app: INestApplicationContext) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions): Server {
    return super.createIOServer(port, {
      ...options,
      path: '/socket.io',
      // Сайт и API на одном origin (nginx на проде, прокси Vite в разработке),
      // поэтому CORS сокету не нужен и не включается: чужой сайт не должен
      // открыть соединение от имени залогиненного сотрудника.
      cors: undefined,
      allowRequest: allowSameOriginHandshake,
      // Картинки и файлы ходят через HTTP; по сокету — только короткие события.
      maxHttpBufferSize: 64 * 1024,
    }) as Server;
  }
}
