import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  // Optional: required and verified for a voluntary change, omitted for the
  // forced first-login change (the user just authenticated).
  @IsOptional()
  @IsString()
  @MaxLength(128)
  currentPassword?: string;

  @IsString()
  @MinLength(6)
  @MaxLength(128)
  newPassword: string;
}
