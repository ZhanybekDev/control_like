import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

// Меняется человеческое название и признак «сдаёт КПД». Код роли неизменен
// намеренно: на него ссылается user.role, и переименование кода — это миграция
// данных, а не правка подписи в интерфейсе.
export class UpdateRoleDto {
  @IsString()
  @Length(2, 64)
  name: string;

  // Необязательно: форма переименования шлёт одно название, и отсутствие поля
  // означает «не трогать», а не «снять галочку».
  @IsOptional()
  @IsBoolean()
  writesKpd?: boolean;
}
