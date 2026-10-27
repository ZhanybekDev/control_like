import { IsString, MaxLength, MinLength } from 'class-validator';

export class AdminChangePasswordDto {
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  newPassword: string;
}
