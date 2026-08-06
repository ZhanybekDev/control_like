import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// Единственная строка настроек сбора: одна сумма и один QR на всю организацию.
// Раньше настройки были по подразделениям — заменено на общие по требованию.
export const FUND_SETTING_ID = 1;

@Entity('fund_setting')
export class FundSetting {
  // Синглтон: строка всегда одна, id зафиксирован константой. PK вместо
  // «просто первой строки» не даёт развестись дублям при гонке.
  @PrimaryColumn({ type: 'int' })
  id: number;

  // Сумма взноса в сомах. Всегда положительная (проверяется в сервисе).
  @Column({ type: 'int' })
  amount: number;

  // Байты QR для оплаты. select:false держит их вне обычных запросов —
  // картинка отдаётся выделенным эндпоинтом и уходит в Telegram.
  @Column({ type: 'bytea', nullable: true, select: false })
  qr: Buffer | null;

  // MIME загруженного QR; он же признак «QR есть» (null = не загружен).
  @Column({ type: 'varchar', nullable: true })
  qrMime: string | null;

  @UpdateDateColumn()
  updatedAt: Date;
}
