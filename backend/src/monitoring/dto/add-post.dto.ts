import { IsString, Matches } from 'class-validator';
import { INSTAGRAM_POST_URL_REGEX } from '../../common/instagram.constants';

export class AddPostDto {
  @IsString()
  @Matches(INSTAGRAM_POST_URL_REGEX, {
    message: 'postUrl must be an Instagram post/reel URL',
  })
  postUrl: string;
}
