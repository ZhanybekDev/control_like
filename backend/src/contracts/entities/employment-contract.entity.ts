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
import { Account } from '../../accounts/entities/account.entity';
import { User } from '../../users/entities/user.entity';

/**
 * Срочный контракт сотрудника.
 *
 * Своих ФИО/должности/ПССИ здесь нет намеренно: они уже есть в `account`, и
 * копия завела бы второй реестр людей, расходящийся с первым. Контракт хранит
 * только то, чего в системе не было, — срок.
 *
 * Состояния (действует / истекает / просрочен) колонкой не хранятся: они
 * выводятся из дат при чтении (см. `contract-status.ts`). Хранимый статус
 * становится ложью на следующий день после пропущенного крона.
 *
 * Даты — ISO-строки `YYYY-MM-DD`, как `account.birthDate`: это календарные даты,
 * а не моменты времени, и часовой пояс к ним неприменим.
 */
@Entity('employment_contract')
export class EmploymentContract {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  accountId: number;

  // CASCADE — тем же правилом, что у `shift` и `proposal`. Цена принята
  // осознанно: `accounts.remove` удаляет строку сотрудника, поэтому вместе с ним
  // уходит и история его контрактов. Расхождение между таблицами, висящими на
  // одном `accountId`, стоило бы дороже.
  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accountId' })
  account: Account;

  // Номер договора в кадровом учёте. null — контракт заведён без номера.
  @Column({ type: 'varchar', nullable: true })
  number: string | null;

  @Column({ type: 'varchar' })
  startDate: string;

  @Index()
  @Column({ type: 'varchar' })
  endDate: string;

  // Фактическое расторжение раньше срока. null — контракт идёт по плану.
  // Не булев флаг: важна именно дата — она освобождает остаток периода для
  // следующего контракта (см. effectiveEndOf).
  @Column({ type: 'varchar', nullable: true })
  terminatedOn: string | null;

  @Column({ type: 'varchar', nullable: true })
  terminationReason: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  // Порог напоминания, уже отправленного сотруднику (30/14/7/3/1/0, -1 —
  // сообщение о том, что срок истёк). null — не напоминали ещё ни разу.
  // Сбрасывается при переносе дат: иначе продлённый контракт, которому был
  // записан порог «1», не напомнил бы о себе больше никогда.
  @Column({ type: 'int', nullable: true })
  lastNotifiedDaysLeft: number | null;

  // То же самое, но для адресного предупреждения кадровику. Отдельная колонка, а
  // не общая: сотрудника и кадровика предупреждают на разных порогах, и одна
  // отметка на двоих гасила бы одно из двух сообщений.
  @Column({ type: 'int', nullable: true })
  hrNotifiedDaysLeft: number | null;

  // Кто оформил. SET NULL, а не CASCADE: уход кадровика из организации не повод
  // стирать контракты, которые он завёл.
  @Column({ type: 'int', nullable: true })
  createdByUserId: number | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'createdByUserId' })
  createdBy: User | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
