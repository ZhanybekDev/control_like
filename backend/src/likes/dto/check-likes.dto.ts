import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';
import { INSTAGRAM_POST_URL_REGEX } from '../../common/instagram.constants';

const trimValue = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CheckLikesDto {
  @Transform(trimValue)
  @IsString()
  @Matches(INSTAGRAM_POST_URL_REGEX, {
    message:
      'postUrl must be an Instagram post/reel URL (e.g. https://www.instagram.com/p/XXXX/)',
  })
  postUrl: string;
}
