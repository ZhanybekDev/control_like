import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/**
 * График смен подразделения.
 *
 * Раньше начало дня, часы автозакрытия и координаты офиса были одни на всю систему.
 * Для организации с ПССИ в Нарыне, Оше, Джалал-Абаде и Центральным аппаратом это
 * означало, что флаг «далеко от офиса» сравнивал всех с одной точкой, а «опоздание» —
 * с одним временем. Теперь у каждого подразделения свои значения.
 *
 * Ключ — название подразделения (`account.pssiName`), то же значение, что редактируется
 * на странице конфигурации в категории `subdivision`. Это picklist, а не внешний ключ:
 * переименование подразделения не должно каскадом ломать графики, поэтому строка просто
 * перестаёт совпадать и подразделение возвращается к общим значениям по умолчанию.
 */
@Entity('shift_schedule')
@Unique(['subdivision'])
export class ShiftSchedule {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  subdivision: string;

  /** Начало рабочего дня, 'ЧЧ:ММ' местного времени: позже — флаг late. */
  @Column({ type: 'varchar' })
  workdayStart: string;

  /** Конец рабочего дня: в это время уходит напоминание «смена ещё открыта». */
  @Column({ type: 'varchar' })
  workdayEnd: string;

  /** Смена, открытая дольше, закрывается ночным сценарием. */
  @Column({ type: 'int' })
  autoCloseHours: number;

  // Координаты офиса подразделения. NULL — флаг far_from_office для него не
  // вычисляется вовсе; это осознанное «проверять нечем», а не «проверено и чисто».
  @Column({ type: 'double precision', nullable: true })
  officeLat: number | null;

  @Column({ type: 'double precision', nullable: true })
  officeLon: number | null;

  @Column({ type: 'int', nullable: true })
  officeRadiusM: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
