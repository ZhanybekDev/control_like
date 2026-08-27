import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MailingTemplate } from './entities/mailing-template.entity';
import {
  EDITABLE_TEXTS,
  editableText,
  type EditableText,
} from './mailing-templates.catalog';
import { renderTemplate, tokensIn, unknownTokens } from './template';

export interface TemplateView {
  code: string;
  mailing: string;
  name: string;
  hint: string;
  /** Что уходит сейчас: свой текст, если он задан, иначе встроенный. */
  body: string;
  /** Встроенный текст — к нему возвращает «Вернуть исходный». */
  defaultBody: string;
  custom: boolean;
  placeholders: { token: string; hint: string; required: boolean }[];
}

/**
 * Текст системного письма: встроенный либо переписанный администратором.
 *
 * Кэш в памяти со сбросом на записи — как в `SettingsService`. Тексты читаются
 * на каждой отправке, строк в таблице девять максимум, и ходить за ними в базу
 * из крона каждую минуту незачем.
 */
@Injectable()
export class MailingTemplatesService implements OnModuleInit {
  private readonly custom = new Map<string, string>();

  constructor(
    @InjectRepository(MailingTemplate)
    private readonly templates: Repository<MailingTemplate>,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.reload();
  }

  /**
   * Текст письма с подставленными значениями.
   *
   * Синхронный намеренно: вызывается внутри сборки писем по списку получателей,
   * и превращать это в цепочку ожиданий ради чтения из кэша не нужно.
   */
  render(code: string, values: Readonly<Record<string, string>>): string {
    return renderTemplate(this.bodyOf(this.textOrThrow(code)), values);
  }

  list(): TemplateView[] {
    return EDITABLE_TEXTS.map((text) => ({
      code: text.code,
      mailing: text.mailing,
      name: text.name,
      hint: text.hint,
      body: this.bodyOf(text),
      defaultBody: text.body,
      custom: this.custom.has(text.code),
      placeholders: text.placeholders.map((placeholder) => ({
        ...placeholder,
      })),
    }));
  }

  async save(code: string, body: string): Promise<TemplateView> {
    const text = this.textOrThrow(code);
    const trimmed = body.trim();
    // Пустое поле — это «вернуть исходный», а не «письмо без текста»: Telegram
    // пустое сообщение всё равно не примет, и отказ пришёл бы уже при отправке.
    if (trimmed.length === 0) {
      return this.reset(code);
    }

    const allowed = text.placeholders.map((placeholder) => placeholder.token);
    const unknown = unknownTokens(trimmed, allowed);
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Таких подстановок нет: ${unknown.map((token) => `{${token}}`).join(', ')}. Пишутся строчными буквами. Доступные: ${allowed.map((token) => `{${token}}`).join(', ') || 'у этого письма подстановок нет'}`,
      );
    }

    const used = new Set(tokensIn(trimmed));
    const missing = text.placeholders
      .filter(
        (placeholder) => placeholder.required && !used.has(placeholder.token),
      )
      .map((placeholder) => `{${placeholder.token}}`);
    if (missing.length > 0) {
      throw new BadRequestException(
        `Без ${missing.join(', ')} письмо теряет смысл — оставьте эту подстановку в тексте`,
      );
    }

    await this.templates.save(this.templates.create({ code, body: trimmed }));
    await this.reload();
    return this.viewOf(text);
  }

  /** Возврат к встроенному тексту: строка удаляется, а не затирается пустотой. */
  async reset(code: string): Promise<TemplateView> {
    const text = this.textOrThrow(code);
    await this.templates.delete(code);
    await this.reload();
    return this.viewOf(text);
  }

  private async reload(): Promise<void> {
    const rows = await this.templates.find();
    this.custom.clear();
    for (const row of rows) {
      this.custom.set(row.code, row.body);
    }
  }

  private bodyOf(text: EditableText): string {
    return this.custom.get(text.code) ?? text.body;
  }

  private viewOf(text: EditableText): TemplateView {
    const view = this.list().find((item) => item.code === text.code);
    if (!view) {
      throw new NotFoundException(`Текст "${text.code}" не найден`);
    }
    return view;
  }

  private textOrThrow(code: string): EditableText {
    const text = editableText(code);
    if (!text) {
      throw new NotFoundException(`Текста с кодом "${code}" нет в каталоге`);
    }
    return text;
  }
}
