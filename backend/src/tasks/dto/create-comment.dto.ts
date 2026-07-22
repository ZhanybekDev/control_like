import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

const MAX_TEXT = 5000;

export class CreateCommentDto {
  // Trimmed before validation so whitespace-only text fails @IsNotEmpty rather
  // than being stored as a blank comment.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  text: string;
}
