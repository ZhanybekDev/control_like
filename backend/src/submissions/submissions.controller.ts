import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { Account } from '../accounts/entities/account.entity';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { VerifySubmissionDto } from './dto/verify-submission.dto';
import { AccountSubmission } from './entities/account-submission.entity';
import { SubmissionsService } from './submissions.service';

// Public self-registration endpoints (@Public below) stay open; moderation
// actions (approve/reject/delete) are admin-only, reads are for any authed user.
@Controller('submissions')
export class SubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateSubmissionDto): Promise<{ status: 'pending' }> {
    return this.submissions.create(dto);
  }

  // Public: the applicant's browser polls this to detect handshake completion.
  // Keyed by the unguessable deep-link token; returns only the status.
  @Public()
  @Get('status/:token')
  getStatusByToken(@Param('token') token: string): Promise<{ status: string }> {
    return this.submissions.getStatusByToken(token);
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

  // Заявка содержит ПИН, телефон, дату рождения и код подтверждения Telegram —
  // то есть секрет аутентификации. Одобрение и отклонение рядом закрыты правом,
  // а чтение списка забыли: оно было открыто любому авторизованному.
  @RequirePermission('accounts.view')
  @Get()
  findAll(): Promise<AccountSubmission[]> {
    return this.submissions.findAll();
  }

  @RequirePermission('accounts.manage')
  @Post(':id/password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  revealPassword(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<{ password: string | null }> {
    return this.submissions.revealPassword(id);
  }

  @RequirePermission('accounts.manage')
  @Post(':id/approve')
  approve(@Param('id', ParseIntPipe) id: number): Promise<Account> {
    return this.submissions.approve(id);
  }

  @RequirePermission('accounts.manage')
  @Post(':id/reject')
  reject(@Param('id', ParseIntPipe) id: number): Promise<AccountSubmission> {
    return this.submissions.reject(id);
  }

  @RequirePermission('accounts.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.submissions.remove(id);
  }
}
