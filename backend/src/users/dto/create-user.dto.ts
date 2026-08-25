import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { UserRole } from '../entities/user.entity';

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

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

  // Существование роли проверяет UsersService по базе — перечислять коды
  // здесь значило бы вернуть хардкод.
  @IsString()
  role: UserRole;
}
