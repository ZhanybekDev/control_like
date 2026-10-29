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
import { ConfigOption } from '../../config-options/entities/config-option.entity';

/**
 * Должность в подразделении — узел оргструктуры.
 *
 * Подчиняется должность должности, а не человек человеку. Человек занимает
 * должность (`account.positionId`), и когда он уходит или его переводят, место
 * остаётся в дереве вместе со всеми, кто ему подчинён: новый руководитель
 * садится на то же место и наследует ветку, а не собирает её заново.
 *
 * Место персональное: на должности стоит не больше одного человека — это
 * держит уникальный индекс `UQ_account_position_holder` на `account`, а не
 * проверка в коде. Троим специалистам одного ПССИ отвечают три должности с
 * одним названием, у каждой свои подчинённые: у человека не бывает двух
 * непосредственных руководителей, а у общей должности с подчинёнными было бы
 * ровно это. Никого на должности — вакансия, и она в дереве видна.
 *
 * Название и подразделение — те же поля, что у аккаунта. Место появляется
 * само, как только кому-то проставили должность в карточке, а свободное
 * место с тем же названием занимает следующий с такой должностью
 * (`org/position-resolver.ts`); кадровику остаётся сказать, кому оно
 * подчиняется. Уникальности на паре нет: одинаковых мест столько, сколько
 * людей.
 *
 * `ON DELETE SET NULL` у родителя: удаление вышестоящей должности не должно
 * уносить ветку — подчинённые становятся корнями и попадаются на глаза.
 * Ацикличность держит `OrgService`, а не база: ограничением «не бывает петель»
 * в SQL не выражается. Запросы поверх `parentId` обязаны нести `CYCLE`.
 */
@Entity('org_position')
export class OrgPosition {
  @PrimaryGeneratedColumn()
  id: number;

  /** Название должности — то же, что `account.position`. */
  @Column({ type: 'varchar' })
  title: string;

  /** Подразделение («Название ПССИ») — то же, что `account.pssiName`. */
  @Column({ type: 'varchar' })
  pssiName: string;

  /** Каноническое подразделение из конфигурации. */
  @Index('IDX_org_position_subdivision')
  @Column({ type: 'int' })
  subdivisionId: number;

  @ManyToOne(() => ConfigOption, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'subdivisionId',
    foreignKeyConstraintName: 'FK_org_position_subdivision',
  })
  subdivision: ConfigOption;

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
