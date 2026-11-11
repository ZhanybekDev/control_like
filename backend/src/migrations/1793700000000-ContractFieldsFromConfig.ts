import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Должность и район контракта теперь выбираются из «Конфигурации», а не
 * вводятся текстом. Записи, заведённые текстом, переводятся на значения
 * конфигурации:
 * - из должности уходит район («Бишкек ш. Ленин р/к САКБнын кызмат жайлары
 *   тазалоочусу» → «Кызмат жайларды тазалоочу») — район живёт в своём поле;
 * - район «ПССИ Ленинского района» → «Бишкек шаарынын Ленин райондук САКБ»;
 * - районы, которых не было вовсе, проставлены по кадровому списку.
 *
 * Строка меняется, только если в ней всё ещё старое значение: запись, которую
 * кадровик уже поправил руками, миграция не трогает. Поэтому же `down` точно
 * возвращает прежний текст.
 */

// Должности из кадрового списка, которых в конфигурации не было.
const NEW_POSITIONS = ['Бухгалтер', 'Мамлекеттик сатып алуучу'] as const;

const CENTRAL = 'Центральный аппарат';
const ALAMUDUN = 'Аламудун райондук САКБ';
const PERVOMAY = 'Бишкек шаарынын Биринчи май райондук САКБ';
const LENIN = 'Бишкек шаарынын Ленин райондук САКБ';

const CLEANER = 'Кызмат жайларды тазалоочу';
const CLERK = 'Иш-кагаздарын жүргүзүүчүсү';

interface FieldChange {
  fullName: string;
  field: 'position' | 'district';
  from: string | null;
  to: string;
}

const CHANGES: readonly FieldChange[] = [
  // Районы
  {
    fullName: 'Абдынасырова Н.А.',
    field: 'district',
    from: null,
    to: CENTRAL,
  },
  {
    fullName: 'Акматова Инабат Аббасовна',
    field: 'district',
    from: null,
    to: ALAMUDUN,
  },
  {
    fullName: 'Барыктабасова Б.',
    field: 'district',
    from: null,
    to: ALAMUDUN,
  },
  { fullName: 'Шейшенаалы к А.', field: 'district', from: null, to: PERVOMAY },
  {
    fullName: 'Акматова Ж.',
    field: 'district',
    from: 'ПССИ Ленинского района',
    to: LENIN,
  },

  // Должности
  {
    fullName: 'Эсенканова Э.',
    field: 'position',
    from: 'Бишкек ш. Ленин р/к САКБнын Иш-кагазд. Жүргүзүүсү',
    to: CLERK,
  },
  {
    fullName: 'Акматова Инабат Аббасовна',
    field: 'position',
    from: 'Аламүдүн р/к САКБнын кызмат жайларды тазалоочусу',
    to: CLEANER,
  },
  {
    fullName: 'Ниязбекова Ж.',
    field: 'position',
    from: 'Бишкек ш. Свердлов р/к САКБнын кызмат жайларды тазалоочусу',
    to: CLEANER,
  },
  {
    fullName: 'Барыктабасова Б.',
    field: 'position',
    from: 'Аламүдүн р/к САКБнын иш-кагаздарды жүргүзүүчүсү',
    to: CLERK,
  },
  {
    fullName: 'Джумабаев М.Дж.',
    field: 'position',
    from: 'Директордун укук маселелер боюнча жардамчысы',
    to: 'Укуктук маселелер боюнча жардамчы',
  },
  {
    fullName: 'Жолдошова К.Ж.',
    field: 'position',
    from: 'Иш-кагаздарды жүргүзүүчү',
    to: CLERK,
  },
  {
    fullName: 'Анаркулова М.Б.',
    field: 'position',
    from: 'Панфилов р/к САКБнын кызмат жайларды тазалоочусу',
    to: CLEANER,
  },
  {
    fullName: 'Исаева Анара',
    field: 'position',
    from: 'Сокулук р/к САКБнын иш-кагаздарды жүргүзүүчүсү',
    to: CLERK,
  },
  {
    fullName: 'Насирдинова Анара Максатовна',
    field: 'position',
    from: 'Чарба башчысы',
    to: 'Чарба башчы',
  },
  {
    fullName: 'Каныбек уулу Ж.',
    field: 'position',
    from: 'IT-адис',
    to: 'IT програмист',
  },
  {
    fullName: 'Акылбек уулу Тилек',
    field: 'position',
    from: 'Бишкек ш. Октябрь р/к САКБнын иш-кагазд. жүргүзүүчү',
    to: CLERK,
  },
  {
    fullName: 'Шейшенаалы к А.',
    field: 'position',
    from: 'Бишкек ш. Биринчи май р/к САКБнын иш-кагаздарды жүргүзүүчүсү',
    to: CLERK,
  },
  {
    fullName: 'Бекеева И.',
    field: 'position',
    from: 'Пресс катчы',
    to: 'Пресс-секретарь',
  },
  {
    fullName: 'Акматова Ж.',
    field: 'position',
    from: 'Бишкек ш. Ленин р/к САКБнын кызмат жайлары тазалоочусу',
    to: CLEANER,
  },
  {
    fullName: 'Умарова Ж.',
    field: 'position',
    from: 'Бишкек ш. Биринчи май р/к САКБнын Кызмат жайлары тазалоочусу',
    to: CLEANER,
  },
];

async function apply(
  queryRunner: QueryRunner,
  change: FieldChange,
  from: string | null,
  to: string | null,
): Promise<void> {
  // Имя колонки — из закрытого списка `FieldChange['field']`, не из данных.
  await queryRunner.query(
    `UPDATE "employment_contract"
     SET "${change.field}" = $1
     WHERE "fullName" = $2 AND "${change.field}" IS NOT DISTINCT FROM $3`,
    [to, change.fullName, from],
  );
}

export class ContractFieldsFromConfig1793700000000 implements MigrationInterface {
  name = 'ContractFieldsFromConfig1793700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const value of NEW_POSITIONS) {
      await queryRunner.query(
        `INSERT INTO "config_option" ("category", "value")
         VALUES ('position', $1)
         ON CONFLICT ("category", "value") DO NOTHING`,
        [value],
      );
    }
    for (const change of CHANGES) {
      await apply(queryRunner, change, change.from, change.to);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const change of [...CHANGES].reverse()) {
      await apply(queryRunner, change, change.to, change.from);
    }
    // Вариант удаляется, только если его не выбрали никому из сотрудников.
    for (const value of NEW_POSITIONS) {
      await queryRunner.query(
        `DELETE FROM "config_option" o
         WHERE o."category" = 'position' AND o."value" = $1
           AND NOT EXISTS (SELECT 1 FROM "account" a WHERE a."position" = $1)`,
        [value],
      );
    }
  }
}
