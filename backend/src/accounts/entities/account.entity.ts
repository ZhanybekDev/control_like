import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity()
export class Account {
  @PrimaryGeneratedColumn()
  id: number;

  // Instagram login, stored normalized (trimmed, lowercased). Must be unique.
  @Column({ unique: true })
  username: string;

  @Column({ type: 'varchar', nullable: true })
  fullName: string | null;

  // Telegram @username for group mentions. Stored without '@', lowercased.
  // null = not set (can't be tagged in the group).
  @Column({ type: 'varchar', nullable: true })
  telegramUsername: string | null;

  // Contact phone in Kyrgyzstan format (+996XXXXXXXXX). Required.
  @Column()
  phone: string;

  @Column({ default: true })
  isActive: boolean;

  // Whether this account follows the subscription target. null = never checked.
  @Column({ type: 'boolean', nullable: true })
  isSubscribed: boolean | null;

  // When the subscription status was last refreshed (null = never).
  @Column({ type: 'timestamp', nullable: true })
  subscriptionCheckedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
