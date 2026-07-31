import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// Настройки сбора на дни рождения для одного подразделения.
//
// Ключ — строковое название ПССИ, а не ссылка на `config_option`: тот справочник
// описан как picklist, не foreign key, и аккаунты хранят именно строку. Поэтому
// переименование подразделения в справочнике осиротит его настройки — они
// просто перестанут находиться, и подразделение будет показано как
// «сбор не настроен». Это осознанное поведение, а не недосмотр.
@Entity('pssi_fund_setting')
export class PssiFundSetting {
  @PrimaryColumn({ type: 'varchar' })
  pssiName: string;

  // Сумма взноса в сомах. Всегда положительная (проверяется в сервисе).
  @Column({ type: 'int' })
  amount: number;

  // Байты QR-кода для оплаты. select:false держит их вне списочных запросов —
  // картинка отдаётся только выделенным эндпоинтом.
  @Column({ type: 'bytea', nullable: true, select: false })
  qr: Buffer | null;

  // MIME загруженного QR; он же признак «QR есть» (null = не загружен).
  // Остаётся выбираемым, чтобы список мог отдать флаг hasQr без чтения байтов.
  @Column({ type: 'varchar', nullable: true })
  qrMime: string | null;

  @UpdateDateColumn()
  updatedAt: Date;
}
