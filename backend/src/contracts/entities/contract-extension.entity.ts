import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { EmploymentContract } from './employment-contract.entity';

/**
 * Одно продление контракта.
 *
 * Продление не заводит второй контракт: договор с человеком один, у него
 * меняется срок, а каждое изменение срока остаётся строкой здесь. Иначе
 * прежняя строка навсегда оставалась бы «просроченной» — дата окончания в
 * прошлом, расторжения нет, — и попадала бы в ежедневную сводку до скончания
 * века.
 */
@Entity('contract_extension')
export class ContractExtension {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('IDX_contract_extension_contract')
  @Column()
  contractId: number;

  @ManyToOne(() => EmploymentContract, (contract) => contract.extensions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'contractId' })
  contract: EmploymentContract;

  /**
   * Каким срок был до этого продления.
   *
   * Хранится, а не выводится из предыдущей строки истории: срок можно
   * поправить и через «Изменить», и тогда цепочка «конец предыдущего = начало
   * следующего» разошлась бы с тем, что произошло на самом деле. История
   * обязана помнить факт, а не пересчитывать его.
   */
  @Column({ type: 'varchar' })
  previousEndDate: string;

  @Column({ type: 'varchar' })
  newEndDate: string;

  // Номер дополнительного соглашения. Отдельно от `contract.number`: тот
  // остаётся номером основного договора, по которому его ищут в бумагах.
  @Column({ type: 'varchar', nullable: true })
  number: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  // Логин может быть отключён и даже переименован, но история продления обязана
  // пережить это: ON DELETE SET NULL, а не CASCADE.
  @Column({ type: 'int', nullable: true })
  extendedByUserId: number | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'extendedByUserId' })
  extendedBy: User | null;

  @CreateDateColumn()
  createdAt: Date;
}
