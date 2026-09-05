import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { RolePermission } from './role-permission.entity';

// Роль — это данные, а не тип в коде. Администратор заводит новые роли из
// интерфейса, и ни одна из них не требует деплоя.
//
// `code` — то, что лежит в `user.role`: колонка пользователя осталась varchar и
// стала внешним ключом сюда. Поэтому таблицу `user` мигрировать не пришлось
// вовсе, а все места, читающие `user.role`, продолжают работать как раньше.
@Entity('role')
export class Role {
  @PrimaryGeneratedColumn()
  id: number;

  // Машинное имя: латиница, цифры, подчёркивание. На него ссылается user.role.
  @Column({ type: 'varchar', unique: true })
  code: string;

  // Человеческое название для интерфейса («Кадровик»).
  @Column({ type: 'varchar' })
  name: string;

  // Роль нельзя удалить и нельзя переименовать её код. Стоит у 'admin' (без
  // него некому раздавать права) и у 'user' (её получают новые логины).
  @Column({ default: false })
  isSystem: boolean;

  // Полный доступ, включая права, которых ещё нет в каталоге. Без этого флага
  // добавление нового права в код молча отрезало бы администратора от новой
  // страницы до тех пор, пока он не проставит себе галочку — которую негде
  // проставить, если новая страница и есть управление ролями.
  @Column({ default: false })
  isSuperuser: boolean;

  // Сдают ли люди этой роли КПД. У водителя или охранника день выглядит так же
  // — приход и уход, — но рассказывать о нём нечего, и молчание таких людей не
  // должно читаться как «не написал отчёт». По умолчанию `true`: роль, заведённая
  // без раздумий, ведёт себя как раньше.
  @Column({ default: true })
  writesKpd: boolean;

  // Роль по умолчанию для новых логинов. Ровно одна такая на всю таблицу —
  // это проверяет RolesService.
  @Column({ default: false })
  isDefault: boolean;

  @OneToMany(() => RolePermission, (permission) => permission.role)
  permissions: RolePermission[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
