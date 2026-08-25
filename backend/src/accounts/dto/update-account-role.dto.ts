import { IsString } from 'class-validator';
import type { UserRole } from '../../users/entities/user.entity';

// Роли — данные, а не литералы: существование роли проверяется по базе в
// AccountsService.setRole. См. docs/ROLES.md.
export class UpdateAccountRoleDto {
  @IsString()
  role: UserRole;
}
