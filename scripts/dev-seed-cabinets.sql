-- Кабинеты для локального стенда (демо-сотрудники из дампа разработки).
-- Повторный запуск ничего не ломает: кабинеты не дублируются, пересадка
-- просто повторяется.
--
--   docker exec -i nod-postgres-1 psql -U postgres -d control_like < scripts/dev-seed-cabinets.sql

INSERT INTO "cabinet" ("number", "name") VALUES
  ('1', 'Приёмная'),
  ('3', 'Бухгалтерия'),
  ('7а', 'Склад ГСМ'),
  ('10', 'Отдел кадров'),
  ('12', 'Юридический отдел')
ON CONFLICT (lower("number")) DO NOTHING;

-- Пустые кабинеты — посмотреть список тредов и выбор кабинета, когда их
-- десятки: номера с буквами и трёхзначные, названия разной длины.
INSERT INTO "cabinet" ("number", "name") VALUES
  ('2', 'Канцелярия'),
  ('4', 'Архив'),
  ('5', 'Отдел закупок'),
  ('6', 'Плановый отдел'),
  ('7б', 'Склад инвентаря'),
  ('8', 'Финансовый отдел'),
  ('9', 'Отдел информационных технологий'),
  ('11', 'Служба безопасности'),
  ('12а', 'Нотариальная группа'),
  ('13', 'Отдел охраны труда'),
  ('14', 'Методический кабинет'),
  ('15', 'Отдел по связям с общественностью и средствами массовой информации'),
  ('16', 'Хозяйственный отдел'),
  ('20', 'Учебный класс'),
  ('21', 'Переговорная'),
  ('101', 'Отдел контроля качества'),
  ('102', 'Аналитический отдел'),
  ('105', 'Отдел документооборота'),
  ('110', 'Приёмная заместителя'),
  ('201', 'Отдел кадрового резерва'),
  ('204', 'Экспертная группа'),
  ('210', 'Отдел внутреннего аудита'),
  ('215', 'Технический отдел'),
  ('301', 'Конференц-зал'),
  ('305', 'Отдел мониторинга'),
  ('310', 'Правовой сектор')
ON CONFLICT (lower("number")) DO NOTHING;

UPDATE "account" SET "cabinetId" = (SELECT id FROM "cabinet" WHERE "number" = '1')
 WHERE username = 'demo.director';
UPDATE "account" SET "cabinetId" = (SELECT id FROM "cabinet" WHERE "number" = '3')
 WHERE username IN ('demo.ops', 'demo.training');
UPDATE "account" SET "cabinetId" = (SELECT id FROM "cabinet" WHERE "number" = '10')
 WHERE username IN ('demo.hr', 'demo.recruit');
UPDATE "account" SET "cabinetId" = (SELECT id FROM "cabinet" WHERE "number" = '12')
 WHERE username IN ('demo.clerk', 'demo.bish2');
UPDATE "account" SET "cabinetId" = (SELECT id FROM "cabinet" WHERE "number" = '7а')
 WHERE username = 'demo.trainer1';

-- Ещё трое — чтобы посмотреть чат глазами каб. 12 и 7а. У них в дампе нет
-- даты рождения и чата с ботом: без даты мастер первого входа закрыл бы собой
-- сайт. Чаты с ботом фиктивные, как у остальных демо, — Telegram их не примет,
-- и в логе это будет видно.
UPDATE "account" SET "birthDate" = '1990-11-11', "telegramChatId" = '100000127'
 WHERE username = 'demo.clerk';
UPDATE "account" SET "birthDate" = '1992-06-15', "telegramChatId" = '100000124'
 WHERE username = 'demo.bish2';
UPDATE "account" SET "birthDate" = '1994-04-03', "telegramChatId" = '100000125'
 WHERE username = 'demo.trainer1';

-- Общий пароль демо-сотрудников для входа на локальном стенде: chat-demo-2026
-- (bcrypt, 10 раундов). Вход — номером телефона из карточки и этим паролем.
UPDATE "user" SET "passwordHash" = '$2b$10$iozxhv0DRTZGfy7CC9OVXeontlWsLi/7cmz3LjQuYYnswV9x2n/pC', "mustChangePassword" = false
 WHERE username IN ('demo.director', 'gulnura_k', 'erlan_zhumabekov', 'demo.training', 'demo.recruit',
                    'demo.clerk', 'demo.bish2', 'demo.trainer1');
