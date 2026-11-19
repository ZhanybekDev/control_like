import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type {
  DataSource,
  EntitySubscriberInterface,
  RemoveEvent,
  TransactionCommitEvent,
  TransactionRollbackEvent,
} from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { StorageService } from '../storage/storage.service';

// Ключ в `queryRunner.data`: ключи объектов удаляемых сотрудников живут там
// от удаления строки до коммита транзакции.
const PENDING_KEYS = 'videoReportObjectKeysToDelete';

interface ObjectKeysRow {
  objectKey: string | null;
  posterKey: string | null;
}

/**
 * Файлы видео удалённого сотрудника.
 *
 * Сотрудника удаляют строкой (`AccountsService.remove` → `manager.remove`), и
 * его видеоотчёты уходят каскадом `ON DELETE CASCADE` — а объекты в MinIO
 * каскад не трогает. Здесь ключи собираются до удаления строки, внутри той же
 * транзакции, а объекты удаляются только после её коммита: откат удаления
 * не должен оставить живые строки без файлов.
 *
 * Сбой удаления объектов после коммита — в лог, а не в ответ: сотрудник уже
 * удалён, и сообщить «не удалось» о сделанном значило бы солгать.
 *
 * Откат (в том числе точки сохранения) сбрасывает все собранные ключи — см.
 * `afterTransactionRollback`.
 */
@Injectable()
export class AccountRemovalSubscriber implements EntitySubscriberInterface<Account> {
  private readonly logger = new Logger(AccountRemovalSubscriber.name);

  constructor(
    @InjectDataSource() dataSource: DataSource,
    private readonly storage: StorageService,
  ) {
    dataSource.subscribers.push(this);
  }

  listenTo(): typeof Account {
    return Account;
  }

  async beforeRemove(event: RemoveEvent<Account>): Promise<void> {
    const accountId = event.entity?.id ?? event.databaseEntity?.id;
    if (accountId === undefined) return;
    const rows: ObjectKeysRow[] = await event.manager.query(
      `SELECT "objectKey", "posterKey" FROM "video_report"
       WHERE "accountId" = $1 AND "mediaDeletedAt" IS NULL`,
      [accountId],
    );
    const keys = rows
      .flatMap((row) => [row.objectKey, row.posterKey])
      .filter((key): key is string => key !== null);
    if (keys.length === 0) return;
    const data = event.queryRunner.data as Record<string, unknown>;
    const pending = (data[PENDING_KEYS] as string[] | undefined) ?? [];
    data[PENDING_KEYS] = [...pending, ...keys];
  }

  afterTransactionCommit(event: TransactionCommitEvent): void {
    // Отпущенная точка сохранения вложенной транзакции — ещё не коммит.
    if (event.queryRunner.isTransactionActive) return;
    const keys = this.takePending(event.queryRunner.data);
    if (keys.length === 0) return;
    // Без ожидания: коммит уже случился, и ответ на удаление сотрудника не
    // должен стоять, пока MinIO разбирается с файлами.
    void this.storage.deleteMany(keys).catch((error: unknown) => {
      this.logger.error(
        `Сотрудник удалён, но файлы его видеоотчётов остались в хранилище: ${keys.join(', ')}`,
        error instanceof Error ? error.stack : String(error),
      );
    });
  }

  /**
   * Любой откат — и всей транзакции, и точки сохранения — сбрасывает
   * собранные ключи: какие из них относятся к отменённому удалению, отсюда не
   * различить. Лучше оставить в хранилище файлы удалённого сотрудника, чем
   * стереть файлы живого.
   */
  afterTransactionRollback(event: TransactionRollbackEvent): void {
    this.takePending(event.queryRunner.data);
  }

  private takePending(data: Record<string, unknown>): string[] {
    const keys = (data[PENDING_KEYS] as string[] | undefined) ?? [];
    delete data[PENDING_KEYS];
    return keys;
  }
}
