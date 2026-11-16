import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** Вид блока: от него зависит, что в нём показывается и кто в нём «сидит». */
export const ORG_UNIT_KINDS = ['leadership', 'unit', 'territorial'] as const;
export type OrgUnitKind = (typeof ORG_UNIT_KINDS)[number];

/**
 * Блок оргструктуры — подразделение: «Директор», «Заместитель директора»,
 * управление, отдел, сектор.
 *
 * Структура рисует подразделения, а не роли доступа: у двух замов одна и
 * та же роль, но ветки разные. Состав блока — все с его должностями
 * (`positions`), все из его подразделений (`subdivisions`) и люди поимённо
 * (`org_unit_member`). Человек может стоять в нескольких блоках.
 *
 * - `leadership` — блок руководителя: если в нём один человек, его имя
 *   пишется прямо в блоке («Заместитель директора Аманов М.К.»).
 * - `unit` — управление, отдел, сектор.
 * - `territorial` — «Территориальные подразделения (ПССИ)»: своих людей нет,
 *   внутри — области и ПССИ из «Конфигурации», люди — по полю «Подразделение»
 *   карточки. Заводить 56 ПССИ блоками вручную не нужно.
 *
 * `ON DELETE RESTRICT` у родителя: блок с подчинёнными не удаляется молча —
 * ветка не должна рассыпаться. Ацикличность держит сервис.
 */
@Entity('org_unit')
export class OrgUnit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  name: string;

  /** Название по-русски для показа; `null` — показывается исходное значение. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  labelRu: string | null;

  /** Название по-кыргызски для показа; `null` — показывается исходное значение. */
  @Column({ type: 'varchar', length: 255, nullable: true })
  labelKy: string | null;

  @Column({ type: 'varchar', default: 'unit' })
  kind: OrgUnitKind;

  /**
   * «Все с этой должностью» — значения справочника «Конфигурация →
   * Должность». Сотрудник с такой должностью, из любого подразделения,
   * стоит в блоке сам.
   */
  @Column({ type: 'varchar', array: true, default: () => "'{}'" })
  positions: string[];

  /**
   * «Всё подразделение» — значения справочника «Конфигурация →
   * Подразделение»: все действующие сотрудники с этим подразделением.
   */
  @Column({ type: 'varchar', array: true, default: () => "'{}'" })
  subdivisions: string[];

  @Index('IDX_org_unit_parent')
  @Column({ type: 'int', nullable: true })
  parentId: number | null;

  @ManyToOne(() => OrgUnit, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'parentId' })
  parent: OrgUnit | null;

  /** Порядок среди братьев слева направо. */
  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  /** Штат по приказу; `null` — не задан. */
  @Column({ type: 'int', nullable: true })
  staffQuota: number | null;

  /**
   * Функциональные обязанности подразделения — свободный текст; показывается
   * при нажатии на блок над списком людей. `null` — не заданы.
   */
  @Column({ type: 'text', nullable: true })
  duties: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
