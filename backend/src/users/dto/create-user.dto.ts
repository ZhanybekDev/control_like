import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import type { UserRole } from '../entities/user.entity';

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const USER_ROLES: readonly UserRole[] = ['admin', 'user'];

export class CreateUserDto {
  // Stored normalized (trimmed, lowercased) to match how login looks users up.
  @Transform(normalizeUsername)
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  username: string;

  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password: string;

  @IsIn(USER_ROLES)
  role: UserRole;
}
