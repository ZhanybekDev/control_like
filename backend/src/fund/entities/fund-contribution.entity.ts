import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Account } from '../../accounts/entities/account.entity';

// Один взнос: чек, присланный сотрудником за конкретный месяц.
//
// Период — 'YYYY-MM' в зоне приложения (Asia/Bishkek), а НЕ в UTC: Бишкек это
// UTC+6, поэтому шесть часов каждые сутки календарный месяц в UTC отличается, и
// платёж 1-го числа рано утром иначе лёг бы в предыдущий месяц.
@Entity('fund_contribution')
@Unique('UQ_fund_contribution_period_account', ['period', 'account'])
export class FundContribution {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  period: string;

  // CASCADE: удаление сотрудника не должно оставлять висячие взносы.
  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accountId' })
  account: Account;

  @Column()
  accountId: number;

  // Байты скриншота чека. select:false — картинка отдаётся отдельным эндпоинтом.
  @Column({ type: 'bytea', select: false })
  receipt: Buffer;

  @Column({ type: 'varchar' })
  receiptMime: string;

  @Column({ type: 'timestamp' })
  paidAt: Date;

  @CreateDateColumn()
  createdAt: Date;
}
