import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  CvApplicationsService,
  type CvApplicationSummary,
} from './cv-applications.service';
import { CvPayload } from './decorators/cv-payload.decorator';
import type { CreateCvApplicationDto } from './dto/create-cv-application.dto';
import { UpdateCvStatusDto } from './dto/update-cv-status.dto';
import type { CvApplication } from './entities/cv-application.entity';

// Same ceiling as employee avatars — the browser already downscales to a
// ≤1024px JPEG, so anything larger is a client that skipped that step.
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const PHOTO_MIME = /^image\/(jpeg|png|webp)$/;

// The public endpoint is the only unauthenticated write in the app, so it gets
// a tight per-IP cap of its own on top of the global limit.
const SUBMIT_THROTTLE_TTL_MS = 60 * 60 * 1000;
const SUBMIT_THROTTLE_LIMIT = 5;

// A multer file, typed locally to avoid depending on @types/multer — same
// approach as accounts.controller.
interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
}

// Submitting is public (candidates have no account); everything else is
// admin-only, because a CV is personal data of someone outside the company.
@UseGuards(RolesGuard)
@Controller('cv-applications')
export class CvApplicationsController {
  constructor(private readonly applications: CvApplicationsService) {}

  @Public()
  @Throttle({
    default: { ttl: SUBMIT_THROTTLE_TTL_MS, limit: SUBMIT_THROTTLE_LIMIT },
  })
  @Post()
  @UseInterceptors(FileInterceptor('photo'))
  @HttpCode(HttpStatus.CREATED)
  async create(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_PHOTO_BYTES }),
          new FileTypeValidator({ fileType: PHOTO_MIME }),
        ],
      }),
    )
    photo: UploadedImage,
    // @CvPayload parses and validates the multipart JSON part itself.
    @CvPayload() dto: CreateCvApplicationDto,
  ): Promise<CvApplicationSummary> {
    return this.applications.create(dto, {
      buffer: photo.buffer,
      mime: photo.mimetype,
    });
  }

  @Roles('admin')
  @Get()
  findAll(): Promise<CvApplicationSummary[]> {
    return this.applications.findAll();
  }

  @Roles('admin')
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<Omit<CvApplication, 'photo'>> {
    return this.applications.findOne(id);
  }

  @Roles('admin')
  @Get(':id/photo')
  async photo(
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ): Promise<void> {
    const photo = await this.applications.getPhoto(id);
    res.setHeader('Content-Type', photo.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(photo.buffer);
  }

  @Roles('admin')
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCvStatusDto,
  ): Promise<CvApplicationSummary> {
    return this.applications.updateStatus(id, dto);
  }

  @Roles('admin')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.applications.remove(id);
  }
}
