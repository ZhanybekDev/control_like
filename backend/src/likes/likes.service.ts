import { Injectable } from '@nestjs/common';
import { AccountsService } from '../accounts/accounts.service';
import { InstagramService } from '../instagram/instagram.service';

export interface LikeCheckResultItem {
  id: number;
  username: string;
  fullName: string | null;
  liked: boolean;
}

export interface LikeCheckResult {
  postUrl: string;
  shortcode: string;
  mediaId: string;
  /** Total likes reported by Instagram for the post. */
  totalLikes: number;
  /** How many likers the API actually returned (Instagram caps this). */
  likersFetched: number;
  /** Number of active accounts checked. */
  checked: number;
  /** How many of the checked accounts liked the post. */
  likedCount: number;
  results: LikeCheckResultItem[];
}

@Injectable()
export class LikesService {
  constructor(
    private readonly accountsService: AccountsService,
    private readonly instagramService: InstagramService,
  ) {}

  async check(postUrl: string): Promise<LikeCheckResult> {
    const accounts = (await this.accountsService.findAll()).filter(
      (a) => a.isActive,
    );
    const { shortcode, mediaId, userCount, likers } =
      await this.instagramService.getPostLikers(postUrl);

    const likerSet = new Set(likers);
    const results: LikeCheckResultItem[] = accounts.map((account) => ({
      id: account.id,
      username: account.username,
      fullName: account.fullName,
      liked: likerSet.has(account.username),
    }));

    return {
      postUrl,
      shortcode,
      mediaId,
      totalLikes: userCount,
      likersFetched: likers.length,
      checked: accounts.length,
      likedCount: results.filter((r) => r.liked).length,
      results,
    };
  }
}
