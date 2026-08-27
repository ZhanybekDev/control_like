import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { SaveTemplateDto } from './dto/save-template.dto';
import {
  MailingTemplatesService,
  type TemplateView,
} from './mailing-templates.service';

// Отдельный контроллер, а не довесок к своим рассылкам: шаблон системного
// письма и своя рассылка — разные сущности, и складывать их в один файл значит
// через месяц искать тексты системных писем в «custom».
@RequirePermission('mailings.view')
@Controller('mailings/templates')
export class MailingTemplatesController {
  constructor(private readonly templates: MailingTemplatesService) {}

  @Get()
  findAll(): TemplateView[] {
    return this.templates.list();
  }

  @RequirePermission('mailings.manage')
  @Put(':code')
  save(
    @Param('code') code: string,
    @Body() dto: SaveTemplateDto,
  ): Promise<TemplateView> {
    return this.templates.save(code, dto.body);
  }

  @RequirePermission('mailings.manage')
  @Delete(':code')
  reset(@Param('code') code: string): Promise<TemplateView> {
    return this.templates.reset(code);
  }
}
