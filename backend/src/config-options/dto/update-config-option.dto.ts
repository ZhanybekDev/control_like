import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateConfigOptionDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  value: string;
}
