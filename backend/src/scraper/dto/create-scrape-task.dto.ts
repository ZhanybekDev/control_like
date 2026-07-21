import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

// Strip leading '#', trim, lowercase — the hashtag as Instagram's tag endpoint
// expects it and as we store/dedupe it.
const normalizeHotWord = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string'
    ? value.replace(/^#+/, '').trim().toLowerCase()
    : value;

export class CreateScrapeTaskDto {
  @Transform(normalizeHotWord)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  hotWord: string;
}
