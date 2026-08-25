import { IsString } from 'class-validator';
import type { UserRole } from '../entities/user.entity';

// Списка допустимых ролей здесь нет намеренно: роли — данные, и перечислять их
// в DTO значило бы возвращать хардкод через заднюю дверь. Существование роли
// проверяет UsersService через RolesService, по базе.
export class UpdateUserRoleDto {
  @IsString()
  role: UserRole;
}
