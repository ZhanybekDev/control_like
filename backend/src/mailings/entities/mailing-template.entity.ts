import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Свой текст системного письма.
 *
 * Строка появляется только когда администратор переписал текст: пустая таблица
 * означает «всё как заводилось», и встроенные тексты остаются единственным
 * источником. Поэтому сброс к исходному — это удаление строки, а не запись
 * пустоты: пустой текст и «текста не задавали» иначе стали бы одним состоянием.
 */
@Entity('mailing_template')
export class MailingTemplate {
  /** Код текста из каталога, он же первичный ключ: свой текст у каждого письма один. */
  @PrimaryColumn({ type: 'varchar' })
  code: string;

  @Column({ type: 'text' })
  body: string;

  @UpdateDateColumn()
  updatedAt: Date;
}
