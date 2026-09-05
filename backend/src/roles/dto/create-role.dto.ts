import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class CreateRoleDto {
  // Формат кода проверяет RolesService: сообщение об ошибке там одно и то же
  // для создания и для будущих переименований, дублировать регулярку в двух
  // местах — значит однажды поправить только одно из них.
  @IsString()
  @Length(2, 32)
  code: string;

  @IsString()
  @Length(2, 64)
  name: string;

  // Сдают ли люди этой роли КПД. Необязательно и по умолчанию `true`: роль,
  // заведённая без раздумий, ведёт себя как все прежние.
  @IsOptional()
  @IsBoolean()
  writesKpd?: boolean;
}
