/**
 * Очередь задач с ограничением одновременных: перекодирование видео съедает
 * процессор целиком, и три параллельных ffmpeg замедлили бы сайт для всех.
 * Задача сама отвечает за свои ошибки — очередь их не ловит и не глушит.
 */
export class WorkQueue {
  private running = 0;
  private readonly pending: (() => Promise<void>)[] = [];

  constructor(private readonly concurrency: number) {}

  push(task: () => Promise<void>): void {
    this.pending.push(task);
    this.drain();
  }

  private drain(): void {
    while (this.running < this.concurrency && this.pending.length > 0) {
      const task = this.pending.shift() as () => Promise<void>;
      this.running += 1;
      void task().finally(() => {
        this.running -= 1;
        this.drain();
      });
    }
  }
}
