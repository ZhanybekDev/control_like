import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Переписка кабинетов.
 *
 * `chat_room` — пара кабинетов, по одной строке на пару: `cabinetLowId <
 * cabinetHighId` плюс уникальность пары не дают завести «3↔10» и «10↔3» двумя
 * тредами. Строка появляется лениво, при первом открытии пары.
 *
 * `chat_message.seq` — монотонный номер внутри треда. Выдаётся из
 * `chat_room.nextSeq` тем же UPDATE, что блокирует строку комнаты, поэтому две
 * одновременные отправки не получат один номер и не разойдутся порядком.
 * Клиент догоняет пропущенное после обрыва связи по `seq`, а повтор отправки
 * гасит уникальность `(roomId, authorId, clientId)`.
 *
 * `authorCabinetId` — снимок кабинета автора на момент отправки: человек может
 * пересесть, а сообщение должно остаться на той стороне треда, откуда ушло.
 *
 * `chat_attachment` — файл в MinIO. Строка заводится до отправки сообщения
 * (загрузка идёт частями), без `messageId` она «висит» и через сутки
 * вычищается. Пересланное сообщение получает свои строки на те же объекты.
 *
 * Прочтение — два слоя. `chat_read_cursor` — докуда человек дочитал тред (из
 * него непрочитанные и вторая галочка). `chat_read_mark` — журнал продвижений
 * курсора диапазонами `(fromSeq, toSeq]` со временем: из него «кто прочитал и
 * когда» для любого сообщения, без строки на каждое сообщение и читателя.
 *
 * Удаление кабинета с перепиской запрещено сервисом, поэтому связи комнаты с
 * кабинетом — `RESTRICT`: база страхует от удаления в обход приложения.
 */
export class CreateChat1788000000100 implements MigrationInterface {
  name = 'CreateChat1788000000100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

    await queryRunner.query(`
      CREATE TABLE "chat_room" (
        "id" SERIAL NOT NULL,
        "cabinetLowId" integer NOT NULL,
        "cabinetHighId" integer NOT NULL,
        "nextSeq" bigint NOT NULL DEFAULT 1,
        "lastMessageAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_room" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_chat_room_pair" CHECK ("cabinetLowId" < "cabinetHighId"),
        CONSTRAINT "UQ_chat_room_pair" UNIQUE ("cabinetLowId", "cabinetHighId"),
        CONSTRAINT "FK_chat_room_low" FOREIGN KEY ("cabinetLowId")
          REFERENCES "cabinet"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_chat_room_high" FOREIGN KEY ("cabinetHighId")
          REFERENCES "cabinet"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_room_high" ON "chat_room" ("cabinetHighId")`,
    );

    await queryRunner.query(`
      CREATE TABLE "chat_message" (
        "id" SERIAL NOT NULL,
        "roomId" integer NOT NULL,
        "seq" bigint NOT NULL,
        "authorId" integer,
        "authorCabinetId" integer,
        "clientId" uuid NOT NULL,
        "kind" character varying(8) NOT NULL,
        "body" text NOT NULL DEFAULT '',
        "payload" jsonb,
        "replyToId" integer,
        "forwardedFromId" integer,
        "forwardOriginAuthorId" integer,
        "forwardOriginCabinetId" integer,
        "taskId" integer,
        "editedAt" TIMESTAMP WITH TIME ZONE,
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_message" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_chat_message_kind"
          CHECK ("kind" IN ('text', 'media', 'file', 'task', 'system')),
        CONSTRAINT "UQ_chat_message_seq" UNIQUE ("roomId", "seq"),
        CONSTRAINT "UQ_chat_message_client" UNIQUE ("roomId", "authorId", "clientId"),
        CONSTRAINT "FK_chat_message_room" FOREIGN KEY ("roomId")
          REFERENCES "chat_room"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_message_author" FOREIGN KEY ("authorId")
          REFERENCES "user"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_chat_message_author_cabinet" FOREIGN KEY ("authorCabinetId")
          REFERENCES "cabinet"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_chat_message_reply" FOREIGN KEY ("replyToId")
          REFERENCES "chat_message"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_chat_message_forwarded" FOREIGN KEY ("forwardedFromId")
          REFERENCES "chat_message"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_chat_message_origin_author" FOREIGN KEY ("forwardOriginAuthorId")
          REFERENCES "user"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_chat_message_origin_cabinet" FOREIGN KEY ("forwardOriginCabinetId")
          REFERENCES "cabinet"("id") ON DELETE SET NULL
      )
    `);
    // Карточка задачи ищется по задаче: смена статуса пишет строку во все
    // треды, куда задачу отправляли. Внешнего ключа на "task" нет намеренно:
    // удалённая задача должна оставить в карточке свой номер — по нему карточки
    // находятся и показывают «задача удалена» (номера задач не повторяются).
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_message_task" ON "chat_message" ("taskId") WHERE "taskId" IS NOT NULL`,
    );
    // Поиск по тексту — подстрока в любом месте, поэтому триграммы, а не btree.
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_message_body_trgm" ON "chat_message" USING gin ("body" gin_trgm_ops)`,
    );

    await queryRunner.query(`
      CREATE TABLE "chat_attachment" (
        "id" uuid NOT NULL,
        "messageId" integer,
        "position" smallint NOT NULL DEFAULT 0,
        "uploaderId" integer NOT NULL,
        "kind" character varying(8) NOT NULL,
        "status" character varying(12) NOT NULL,
        "objectKey" character varying NOT NULL,
        "thumbKey" character varying,
        "posterKey" character varying,
        "s3UploadId" character varying,
        "mime" character varying(200) NOT NULL,
        "size" bigint NOT NULL,
        "originalName" character varying(255) NOT NULL,
        "partSize" integer NOT NULL,
        "partCount" integer NOT NULL,
        "width" integer,
        "height" integer,
        "durationMs" integer,
        "failureReason" character varying(300),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_attachment" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_chat_attachment_kind"
          CHECK ("kind" IN ('image', 'video', 'file')),
        CONSTRAINT "CHK_chat_attachment_status"
          CHECK ("status" IN ('uploading', 'processing', 'ready', 'failed')),
        CONSTRAINT "FK_chat_attachment_message" FOREIGN KEY ("messageId")
          REFERENCES "chat_message"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_attachment_uploader" FOREIGN KEY ("uploaderId")
          REFERENCES "user"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_attachment_message" ON "chat_attachment" ("messageId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_attachment_unbound" ON "chat_attachment" ("createdAt") WHERE "messageId" IS NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE "chat_read_cursor" (
        "roomId" integer NOT NULL,
        "userId" integer NOT NULL,
        "lastReadSeq" bigint NOT NULL DEFAULT 0,
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_read_cursor" PRIMARY KEY ("roomId", "userId"),
        CONSTRAINT "FK_chat_read_cursor_room" FOREIGN KEY ("roomId")
          REFERENCES "chat_room"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_read_cursor_user" FOREIGN KEY ("userId")
          REFERENCES "user"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "chat_read_mark" (
        "id" SERIAL NOT NULL,
        "roomId" integer NOT NULL,
        "userId" integer NOT NULL,
        "fromSeq" bigint NOT NULL,
        "toSeq" bigint NOT NULL,
        "readAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_read_mark" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_chat_read_mark_range" CHECK ("fromSeq" < "toSeq"),
        CONSTRAINT "FK_chat_read_mark_room" FOREIGN KEY ("roomId")
          REFERENCES "chat_room"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_read_mark_user" FOREIGN KEY ("userId")
          REFERENCES "user"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_chat_read_mark_room_to" ON "chat_read_mark" ("roomId", "toSeq")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "chat_read_mark"`);
    await queryRunner.query(`DROP TABLE "chat_read_cursor"`);
    await queryRunner.query(`DROP TABLE "chat_attachment"`);
    await queryRunner.query(`DROP TABLE "chat_message"`);
    await queryRunner.query(`DROP TABLE "chat_room"`);
  }
}
