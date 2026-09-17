import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Должность в подразделении — узел оргструктуры.
 *
 * Подчиняется должность должности, а не человек человеку. Человек занимает
 * должность (`account.positionId`), и когда он уходит или его переводят, место
 * остаётся в дереве вместе со всеми, кто ему подчинён: новый руководитель
 * садится на то же место и наследует ветку, а не собирает её заново. На
 * должности может стоять несколько человек («Специалист» ×3) — и ни одного,
 * тогда это вакансия, и она в дереве видна.
 *
 * Должность определяют два поля, которые у аккаунта уже есть: подразделение и
 * название. Поэтому пара уникальна, а сама должность появляется сама, как
 * только кому-то проставили её в карточке (`org/position-resolver.ts`);
 * кадровику остаётся лишь сказать, кому она подчиняется.
 *
 * `ON DELETE SET NULL` у родителя: удаление вышестоящей должности не должно
 * уносить ветку — подчинённые становятся корнями и попадаются на глаза.
 * Ацикличность держит `OrgService`, а не база: ограничением «не бывает петель»
 * в SQL не выражается. Запросы поверх `parentId` обязаны нести `CYCLE`.
 */
@Entity('org_position')
@Unique('UQ_org_position_unit_title', ['pssiName', 'title'])
export class OrgPosition {
  @PrimaryGeneratedColumn()
  id: number;

  /** Название должности — то же, что `account.position`. */
  @Column({ type: 'varchar' })
  title: string;

  /** Подразделение («Название ПССИ») — то же, что `account.pssiName`. */
  @Column({ type: 'varchar' })
  pssiName: string;

  /** `null` — корень дерева: директор либо должность, которую ещё не подвесили. */
  @Index('IDX_org_position_parent')
  @Column({ type: 'int', nullable: true })
  parentId: number | null;

  @ManyToOne(() => OrgPosition, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parentId' })
  parent: OrgPosition | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
