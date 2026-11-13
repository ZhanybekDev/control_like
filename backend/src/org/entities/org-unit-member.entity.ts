import { CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

/**
 * Человек в блоке оргструктуры поимённо — «кого-то конкретного» из
 * должности, подразделения или просто сотрудника. Один человек может стоять
 * в нескольких блоках. Удаление блока или карточки убирает запись само.
 */
@Entity('org_unit_member')
export class OrgUnitMember {
  @PrimaryColumn({ type: 'int' })
  unitId: number;

  @Index('IDX_org_unit_member_account')
  @PrimaryColumn({ type: 'int' })
  accountId: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
