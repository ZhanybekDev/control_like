import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { TrimmedString } from '../../common/validation';

const MAX_TEXT = 5000;

export class CreateCommentDto {
  @TrimmedString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  text: string;
}
