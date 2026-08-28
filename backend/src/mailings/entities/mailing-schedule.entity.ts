import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Своё время отправки системного письма.
 *
 * Строка появляется только когда администратор его изменил: пустая таблица
 * означает «как заводилось», и время берётся из каталога. Поэтому «вернуть
 * исходное» — это удаление строки, а не запись значения по умолчанию: иначе
 * изменение времени в коде не дошло бы до тех, кто однажды нажал «сохранить».
 */
@Entity('mailing_schedule')
export class MailingSchedule {
  /** Код рассылки: время у неё одно. */
  @PrimaryColumn({ type: 'varchar' })
  mailing: string;

  /** `ЧЧ:ММ` в зоне приложения. */
  @Column({ type: 'varchar' })
  sendAt: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
