import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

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
      // Картинки и файлы ходят через HTTP; по сокету — только короткие события.
      maxHttpBufferSize: 64 * 1024,
    }) as Server;
  }
}
