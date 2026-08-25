import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import {
  CV_DOCUMENT_KINDS,
  CV_DOCUMENT_MIME,
  MAX_DOCUMENT_BYTES,
  type CvDocumentKind,
} from './cv-questionnaire.constants';
import {
  CvApplicationsService,
  type CvApplicationDetail,
  type CvApplicationSummary,
  type IncomingDocument,
} from './cv-applications.service';
import { CvPayload } from './decorators/cv-payload.decorator';
import type { CreateCvApplicationDto } from './dto/create-cv-application.dto';
import { UpdateCvStatusDto } from './dto/update-cv-status.dto';

// Same ceiling as employee avatars — the browser already downscales to a
// ≤1024px JPEG, so anything larger is a client that skipped that step.
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const PHOTO_MIME = /^image\/(jpeg|png|webp)$/;

// The public endpoint is the only unauthenticated write in the app, so it gets
// a tight per-IP cap of its own on top of the global limit.
const SUBMIT_THROTTLE_TTL_MS = 60 * 60 * 1000;
const SUBMIT_THROTTLE_LIMIT = 5;

// One multipart field per attachment kind, plus the photo.
const UPLOAD_FIELDS = [
  { name: 'photo', maxCount: 1 },
  ...CV_DOCUMENT_KINDS.map((kind) => ({ name: kind, maxCount: 1 })),
];

// A multer file, typed locally to avoid depending on @types/multer — same
// approach as accounts.controller.
interface UploadedFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

type UploadedFileMap = Partial<Record<string, UploadedFile[]>>;

// Validated by hand rather than through ParseFilePipe: that pipe inspects one
// field, and this endpoint takes four. Rejecting explicitly also lets the
// message name the offending attachment.
function requirePhoto(files: UploadedFileMap): UploadedFile {
  const photo = files.photo?.[0];
  if (!photo) {
    throw new BadRequestException('Прикрепите фотографию');
  }
  if (photo.size > MAX_PHOTO_BYTES) {
    throw new BadRequestException('Фотография больше 3 МБ');
  }
  if (!PHOTO_MIME.test(photo.mimetype)) {
    throw new BadRequestException('Фотография должна быть изображением');
  }
  return photo;
}

// Attachments are optional; whichever arrived is checked and kept.
function collectDocuments(files: UploadedFileMap): IncomingDocument[] {
  return CV_DOCUMENT_KINDS.flatMap((kind: CvDocumentKind) => {
    const file = files[kind]?.[0];
    if (!file) return [];
    if (file.size > MAX_DOCUMENT_BYTES) {
      throw new BadRequestException(`Файл «${kind}» больше 10 МБ`);
    }
    if (!CV_DOCUMENT_MIME.test(file.mimetype)) {
      throw new BadRequestException(
        `Файл «${kind}» должен быть PDF или изображением`,
      );
    }
    return [
      {
        kind,
        buffer: file.buffer,
        mime: file.mimetype,
        fileName: file.originalname,
      },
    ];
  });
}

// Submitting is public (candidates have no account); everything else is
// admin-only, because a CV is personal data of someone outside the company.
@Controller('cv-applications')
export class CvApplicationsController {
  constructor(private readonly applications: CvApplicationsService) {}

  @Public()
  @Throttle({
    default: { ttl: SUBMIT_THROTTLE_TTL_MS, limit: SUBMIT_THROTTLE_LIMIT },
  })
  @Post()
  @UseInterceptors(FileFieldsInterceptor(UPLOAD_FIELDS))
  @HttpCode(HttpStatus.CREATED)
  async create(
    @UploadedFiles() files: UploadedFileMap,
    // @CvPayload parses and validates the multipart JSON part itself.
    @CvPayload() dto: CreateCvApplicationDto,
  ): Promise<CvApplicationSummary> {
    const photo = requirePhoto(files);
    return this.applications.create(
      dto,
      { buffer: photo.buffer, mime: photo.mimetype },
      collectDocuments(files),
    );
  }

  @RequirePermission('cv.view')
  @Get()
  findAll(): Promise<CvApplicationSummary[]> {
    return this.applications.findAll();
  }

  @RequirePermission('cv.view')
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number): Promise<CvApplicationDetail> {
    return this.applications.findOne(id);
  }

  @RequirePermission('cv.view')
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

  @RequirePermission('cv.view')
  @Get(':id/documents/:kind')
  async document(
    @Param('id', ParseIntPipe) id: number,
    @Param('kind') kind: string,
    @Res() res: Response,
  ): Promise<void> {
    if (!CV_DOCUMENT_KINDS.includes(kind as CvDocumentKind)) {
      throw new BadRequestException(`Unknown document kind: ${kind}`);
    }
    const file = await this.applications.getDocument(
      id,
      kind as CvDocumentKind,
    );
    res.setHeader('Content-Type', file.mime);
    // inline so a PDF or image opens in the browser instead of downloading.
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(file.fileName ?? kind)}`,
    );
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(file.buffer);
  }

  @RequirePermission('cv.manage')
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCvStatusDto,
  ): Promise<CvApplicationSummary> {
    return this.applications.updateStatus(id, dto);
  }

  @RequirePermission('cv.manage')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.applications.remove(id);
  }
}
