import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { ROLES_KEY } from '../auth.constants';

// Restricts a route to the listed roles. Enforced by RolesGuard, which relies on
// the global JwtAuthGuard having already attached request.user.
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
