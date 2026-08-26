import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { ContractExtension } from './contract-extension.entity';

/**
 * Срочный контракт.
 *
 * Данные человека — собственные колонки, а не ссылка на сотрудника: контрактник
 * в системе не заводится, доступа к приложению у него нет. Это и не второй
 * реестр людей — кадровый документ обязан помнить, кем человек был на момент
 * подписания, и не меняться следом за чужой карточкой.
 *
 * `pin` и `district` nullable: в кадровом списке 2026 года их нет ни у одной
 * строки. Обязательность живёт в DTO и в форме — новую запись без них завести
 * нельзя, а перенесённая честно показывает пробел.
 *
 * Состояния (действует / истекает / просрочен) колонкой не хранятся: они
 * выводятся из дат при чтении (см. `contract-status.ts`).
 *
 * Даты — ISO-строки `YYYY-MM-DD`: это календарные даты, а не моменты времени.
 */
@Entity('employment_contract')
export class EmploymentContract {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  fullName: string;

  @Column({ type: 'varchar', nullable: true })
  position: string | null;

  // ПИН — единственное, чем один человек надёжно отличается от другого: ФИО в
  // кадровом списке сокращены до инициалов, и однофамильцы неразличимы. По нему
  // же ищется пересечение сроков, поэтому он проиндексирован.
  @Index()
  @Column({ type: 'varchar', nullable: true })
  pin: string | null;

  @Column({ type: 'varchar', nullable: true })
  district: string | null;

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

  // Порог адресного предупреждения, уже отправленного кадровику. Личной отметки
  // сотрудника больше нет: писать ему некуда — в системе его не существует.
  @Column({ type: 'int', nullable: true })
  hrNotifiedDaysLeft: number | null;

  // Кто оформил. SET NULL, а не CASCADE: уход кадровика из организации не повод
  // стирать контракты, которые он завёл.
  @Column({ type: 'int', nullable: true })
  createdByUserId: number | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'createdByUserId' })
  createdBy: User | null;

  // История продлений: договор один, срок у него менялся. Список пуст, пока
  // контракт ни разу не продлевали.
  @OneToMany(() => ContractExtension, (extension) => extension.contract)
  extensions: ContractExtension[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
