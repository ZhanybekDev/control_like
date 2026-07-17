import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Account } from '../accounts/entities/account.entity';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { VerifySubmissionDto } from './dto/verify-submission.dto';
import { AccountSubmission } from './entities/account-submission.entity';
import { SubmissionsService } from './submissions.service';

// Public self-registration endpoints (@Public below) stay open; moderation
// actions (approve/reject/delete) are admin-only, reads are for any authed user.
@UseGuards(RolesGuard)
@Controller('submissions')
export class SubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  // Public, no-verification path: submit straight to moderation. Active while the
  // bio-code verification flow is disabled on the frontend.
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreateSubmissionDto): Promise<{ status: string }> {
    await this.submissions.createDirect(dto);
    return { status: 'received' };
  }

  // Public, step 1. Issues the code to place in the Instagram bio (each call hits
  // the IG profile API once), so the per-IP limit is tight.
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('request-code')
  @HttpCode(HttpStatus.OK)
  requestCode(
    @Body() dto: CreateSubmissionDto,
  ): Promise<{ code: string; instagramUsername: string }> {
    return this.submissions.requestCode(dto);
  }

  // Public, step 2 — reads the applicant's bio and checks for the code.
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verify(@Body() dto: VerifySubmissionDto): Promise<{ status: string }> {
    await this.submissions.verify(dto);
    return { status: 'verified' };
  }

  @Get()
  findAll(): Promise<AccountSubmission[]> {
    return this.submissions.findAll();
  }

  @Roles('admin')
  @Post(':id/approve')
  approve(@Param('id', ParseIntPipe) id: number): Promise<Account> {
    return this.submissions.approve(id);
  }

  @Roles('admin')
  @Post(':id/reject')
  reject(@Param('id', ParseIntPipe) id: number): Promise<AccountSubmission> {
    return this.submissions.reject(id);
  }

  @Roles('admin')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.submissions.remove(id);
  }
}
