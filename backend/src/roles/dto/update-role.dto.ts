import { IsString, Length } from 'class-validator';

// Меняется только человеческое название. Код роли неизменен намеренно: на него
// ссылается user.role, и переименование кода — это миграция данных, а не правка
// подписи в интерфейсе.
export class UpdateRoleDto {
  @IsString()
  @Length(2, 64)
  name: string;
}
