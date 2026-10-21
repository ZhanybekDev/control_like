import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Подписка браузера на Web Push. У человека их столько, сколько браузеров,
 * где он нажал «Включить уведомления». Мёртвую подписку (push-сервис ответил
 * 404/410) удаляет отправка — браузер её уже забыл.
 */
@Entity('push_subscription')
export class PushSubscription {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 64, nullable: true })
  browserBinding: string | null;

  @Column({ type: 'varchar', length: 1000, unique: true })
  endpoint: string;

  @Column({ type: 'varchar', length: 200 })
  p256dh: string;

  @Column({ type: 'varchar', length: 100 })
  auth: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  userAgent: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lastSuccessAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
