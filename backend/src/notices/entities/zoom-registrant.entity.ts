import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Account } from '../../accounts/entities/account.entity';
import { MandatoryNotice } from './mandatory-notice.entity';

/**
 * Регистрация получателя Zoom-уведомления в Zoom: личная ссылка, под которой
 * он входит с названием своего подразделения. `clickedAt` — перешёл по
 * кнопке на сайте; `attended` — был на встрече по отчёту Zoom.
 */
@Entity('mandatory_notice_zoom_registrant')
@Unique('UQ_mandatory_notice_zoom_registrant', ['noticeId', 'accountId'])
export class ZoomRegistrant {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  noticeId: number;

  @ManyToOne(() => MandatoryNotice, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'noticeId' })
  notice: MandatoryNotice;

  @Column({ type: 'int' })
  accountId: number;

  @ManyToOne(() => Account, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'accountId' })
  account: Account;

  @Column({ type: 'varchar' })
  registrantId: string;

  @Column({ type: 'varchar', length: 2000 })
  joinUrl: string;

  @Column({ type: 'timestamptz', nullable: true })
  clickedAt: Date | null;

  @Column({ type: 'boolean', default: false })
  attended: boolean;
}
