import { IsIn } from 'class-validator';
import type { UserRole } from '../../users/entities/user.entity';

const USER_ROLES: readonly UserRole[] = ['admin', 'hr', 'user'];

export class UpdateAccountRoleDto {
  @IsIn(USER_ROLES)
  role: UserRole;
}
