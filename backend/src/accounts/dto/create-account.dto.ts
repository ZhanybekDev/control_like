import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

// Instagram usernames: letters, digits, dots and underscores, up to 30 chars.
const INSTAGRAM_USERNAME = /^[a-zA-Z0-9._]{1,30}$/;

const normalizeUsername = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateAccountDto {
  @Transform(normalizeUsername)
  @IsString()
  @Matches(INSTAGRAM_USERNAME, {
    message:
      'username must contain only letters, digits, dots or underscores (max 30 chars)',
  })
  username: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  fullName?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
