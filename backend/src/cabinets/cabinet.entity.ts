import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Кабинет — дверь, в которую несут бумагу. Между кабинетами идёт переписка:
 * чат — всегда пара кабинетов, личных чатов в системе нет.
 *
 * Номер — строка, а не число: бывают «3а» и «Приёмная». Уникален без учёта
 * регистра (`UQ_cabinet_number` по `lower(number)`).
 */
@Entity('cabinet')
export class Cabinet {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 20 })
  number: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'int', nullable: true })
  parentId: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
