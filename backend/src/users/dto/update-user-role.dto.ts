import { IsIn } from 'class-validator';
import type { UserRole } from '../entities/user.entity';

const USER_ROLES: readonly UserRole[] = ['admin', 'user'];

export class UpdateUserRoleDto {
  @IsIn(USER_ROLES)
  role: UserRole;
}
