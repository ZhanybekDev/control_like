import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

const trimValue = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CheckLikesDto {
  @Transform(trimValue)
  @IsString()
  @Matches(/instagram\.com\/(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+/, {
    message:
      'postUrl must be an Instagram post/reel URL (e.g. https://www.instagram.com/p/XXXX/)',
  })
  postUrl: string;
}
