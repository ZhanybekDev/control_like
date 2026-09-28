-- Кабинеты для локального стенда (демо-сотрудники из дампа разработки).
-- Повторный запуск ничего не ломает: кабинеты не дублируются, пересадка
-- просто повторяется.
--
--   docker exec -i nod-postgres-1 psql -U postgres -d control_like < scripts/dev-seed-cabinets.sql

INSERT INTO "cabinet" ("number", "name") VALUES
  ('1', 'Приёмная'),
  ('3', 'Бухгалтерия'),
  ('10', 'Отдел кадров'),
  ('12', 'Юридический отдел')
ON CONFLICT (lower("number")) DO NOTHING;

UPDATE "account" SET "cabinetId" = (SELECT id FROM "cabinet" WHERE "number" = '1')
 WHERE username = 'demo.director';
UPDATE "account" SET "cabinetId" = (SELECT id FROM "cabinet" WHERE "number" = '3')
 WHERE username IN ('demo.ops', 'demo.training');
UPDATE "account" SET "cabinetId" = (SELECT id FROM "cabinet" WHERE "number" = '10')
 WHERE username IN ('demo.hr', 'demo.recruit');

-- Настоящие ПИНы (пол + дата рождения из карточки), иначе мастер первого
-- входа требует заменить временный ПИН и закрывает собой весь сайт.
UPDATE "account" SET pin = '11309198500011' WHERE username = 'demo.director';
UPDATE "account" SET pin = '22010198500022' WHERE username = 'demo.hr';
UPDATE "account" SET pin = '12611198500033' WHERE username = 'demo.ops';
UPDATE "account" SET pin = '20201198600044' WHERE username = 'demo.training';
UPDATE "account" SET pin = '10802198600055' WHERE username = 'demo.recruit';

-- Общий пароль демо-сотрудников для входа на локальном стенде: chat-demo-2026
-- (bcrypt, 10 раундов). Вход — ПИНом из строк выше и этим паролем.
UPDATE "user" SET "passwordHash" = '$2b$10$iozxhv0DRTZGfy7CC9OVXeontlWsLi/7cmz3LjQuYYnswV9x2n/pC', "mustChangePassword" = false
 WHERE username IN ('demo.director', 'gulnura_k', 'erlan_zhumabekov', 'demo.training', 'demo.recruit');
