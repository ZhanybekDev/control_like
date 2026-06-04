import { Body, Controller, Post } from '@nestjs/common';
import { CheckLikesDto } from './dto/check-likes.dto';
import { LikesService, type LikeCheckResult } from './likes.service';

@Controller('likes')
export class LikesController {
  constructor(private readonly likesService: LikesService) {}

  @Post('check')
  check(@Body() dto: CheckLikesDto): Promise<LikeCheckResult> {
    return this.likesService.check(dto.postUrl);
  }
}
