import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import { RealtimeService } from '../realtime/realtime.service';
import { ServerEvent } from '../realtime/realtime.events';
import type { CabinetRef } from './dto/chat.views';
import { PERSON_SELECT } from './chat-directory.service';
import { LOCK_CABINET_TREE_SHARED_SQL } from '../cabinets/cabinet-access-audit';

// Строгие предки. Цикл от ручного SQL не должен зациклить запрос доступа.
export const OBSERVERS_CTE = `WITH RECURSIVE hierarchy(child, parent) AS (
  SELECT id, "parentId" FROM cabinet WHERE "parentId" IS NOT NULL
  UNION ALL
  SELECT h.child, c."parentId" FROM hierarchy h JOIN cabinet c ON c.id = h.parent
    WHERE c."parentId" IS NOT NULL
) CYCLE parent SET cycle USING path,
observers AS (
  SELECT DISTINCT r.id AS "roomId", h.parent AS "cabinetId"
    FROM chat_room r JOIN hierarchy h ON h.child IN (r."cabinetLowId", r."cabinetHighId")
   WHERE NOT h.cycle AND h.parent NOT IN (r."cabinetLowId", r."cabinetHighId")
     AND NOT EXISTS (SELECT 1 FROM hierarchy up WHERE NOT up.cycle
       AND up.child = h.parent AND up.parent IN (r."cabinetLowId", r."cabinetHighId"))
)`;

@Injectable()
export class ChatObservationPolicy {
  readonly enabled: boolean;
  private readonly logger = new Logger(ChatObservationPolicy.name);

  constructor(
    config: ConfigService,
    private readonly db: DataSource,
    private readonly realtime: RealtimeService,
  ) {
    const value = config.get<string>('CHAT_OBSERVATION_ENABLED');
    if (value !== undefined && value !== 'true' && value !== 'false') {
      throw new Error('CHAT_OBSERVATION_ENABLED must be true or false');
    }
    this.enabled = value === 'true';
  }

  async canObserve(
    cabinetId: number,
    roomId: number,
    manager?: EntityManager,
  ): Promise<boolean> {
    if (!this.enabled) return false;
    const rows = await (manager ?? this.db).query<{ allowed: boolean }[]>(
      `${OBSERVERS_CTE}
      SELECT EXISTS (SELECT 1 FROM observers WHERE "roomId" = $1 AND "cabinetId" = $2) AS allowed`,
      [roomId, cabinetId],
    );
    return rows[0].allowed;
  }

  async observers(roomId: number): Promise<CabinetRef[]> {
    if (!this.enabled) return [];
    return this.db.query(
      `${OBSERVERS_CTE} SELECT c.id, c.number, c.name FROM observers o
      JOIN cabinet c ON c.id = o."cabinetId" WHERE o."roomId" = $1 ORDER BY c.id`,
      [roomId],
    );
  }

  async changed(roomId: number): Promise<void> {
    if (!this.enabled) return;
    try {
      await this.db.transaction(async (manager) => {
        // После ожидания замка нужен новый SQL-снимок: изменение структуры или
        // пересадка не должны вклиниться между проверкой и постановкой события.
        await manager.query(LOCK_CABINET_TREE_SHARED_SQL);
        const people = await manager.query<{ userId: number }[]>(
          `${OBSERVERS_CTE} ${PERSON_SELECT}
        JOIN observers o ON o."cabinetId" = a."cabinetId"
        WHERE o."roomId" = $1 AND u."disabledAt" IS NULL`,
          [roomId],
        );
        for (const person of people) {
          this.realtime.toUser(person.userId, ServerEvent.ObservedRoomChanged, {
            roomId,
          });
        }
      });
    } catch (error) {
      // Сбой дополнительной инвалидации не отменяет уже сохранённое сообщение,
      // уведомления участников или успешную обработку вложения.
      this.logger.error(
        `Не удалось обновить наблюдение треда #${roomId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
