import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// Код роли — внешний ключ на `role.code` (FK_user_role_code). Это строка, а не
// union-тип, намеренно: роли заводит администратор из интерфейса, и новая роль
// не должна требовать правки кода. Какие роли существуют и что каждая может —
// спрашивают у RolesService, а не у компилятора. См. docs/ROLES.md.
//
// Роль у логина ровно одна. Комбинация вроде «кадровик и касса» делается новой
// ролью с нужными галочками, а не списком ролей на пользователе.
export type UserRole = string;

@Entity()
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'notifications_enabled', default: false })
  notificationsEnabled: boolean;

  // Login name, stored normalized (trimmed, lowercased). Must be unique.
  @Column({ unique: true })
  username: string;

  // bcrypt hash — never the raw password. Excluded from default selects.
  @Column({ select: false })
  passwordHash: string;

  @Column({ type: 'varchar', default: 'user' })
  role: UserRole;

  // Auto-provisioned logins start with the shared default password (123456) and
  // must set their own on first login. Cleared once they change it.
  @Column({ default: false })
  mustChangePassword: boolean;

  // Владелец системы: его роль не меняет никто, и удалить его нельзя — ни
  // другому администратору, ни ему самому. Роль `admin` даёт полный доступ, но
  // делает администраторов равными, а равные могут разжаловать друг друга.
  // Такой логин в базе ровно один — это держит частичный уникальный индекс
  // `UQ_user_single_owner`: два владельца снова означали бы равных.
  @Column({ default: false })
  isOwner: boolean;

  // Set when the person's account was deleted. The row itself stays: tasks,
  // comments and proposals reference it with ON DELETE CASCADE, so deleting the
  // login would silently destroy work — including tasks this person handed to
  // OTHERS. A disabled login authenticates nothing: JwtStrategy rejects it (so a
  // live session dies on the next request) and login refuses it.
  @Column({ type: 'timestamp', nullable: true })
  disabledAt: Date | null;

  @Column({ type: 'varchar', nullable: true, select: false })
  passwordCipher: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
