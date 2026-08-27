import {
  isEmptyReportDoc,
  reportDocText,
  sanitizeReportDoc,
} from './report-doc';

const doc = (content: unknown[]) => ({ type: 'doc', content });
const para = (text: string, marks?: string[]) =>
  doc([
    {
      type: 'paragraph',
      content: [
        { type: 'text', text, marks: marks?.map((type) => ({ type })) },
      ],
    },
  ]);

describe('sanitizeReportDoc', () => {
  /**
   * HTML сюда не попадает вовсе — попадать нечему. Проверяем, что подделанный
   * запрос не протащит ни чужой узел, ни чужое начертание.
   */
  it.each([
    [{ type: 'script', content: [] }, 'чужой блок'],
    [{ type: 'image', attrs: { src: 'x' } }, 'картинка'],
    [
      { type: 'paragraph', content: [{ type: 'iframe' }] },
      'вложенный чужой узел',
    ],
  ])('выбрасывает неизвестный узел (%#: %s)', (node) => {
    const clean = sanitizeReportDoc(doc([node]));

    expect(JSON.stringify(clean)).not.toMatch(/script|image|iframe/);
  });

  it('выбрасывает неизвестное начертание, оставляя текст', () => {
    const clean = sanitizeReportDoc(para('Отчёт', ['bold', 'link', 'blink']));

    expect(reportDocText(clean)).toBe('Отчёт');
    expect(JSON.stringify(clean)).toContain('bold');
    expect(JSON.stringify(clean)).not.toMatch(/link|blink/);
  });

  // Текст остаётся текстом: он вставится символами, а не разметкой.
  it('угловые скобки в тексте не превращаются в разметку', () => {
    const clean = sanitizeReportDoc(para('<script>alert(1)</script>'));

    expect(reportDocText(clean)).toBe('<script>alert(1)</script>');
    expect(clean.content[0].type).toBe('paragraph');
  });

  it('мусор вместо документа даёт пустой документ, а не падение', () => {
    for (const raw of [null, undefined, 'строка', 42, [], { content: 'нет' }]) {
      expect(sanitizeReportDoc(raw)).toEqual({ type: 'doc', content: [] });
    }
  });

  it('уровень заголовка приводится к разрешённому', () => {
    const clean = sanitizeReportDoc(
      doc([
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [{ type: 'text', text: 'Заголовок' }],
        },
      ]),
    );

    expect(
      (clean.content[0] as { attrs?: { level?: number } }).attrs?.level,
    ).toBe(2);
  });

  /**
   * Обратная проверка — та, ради которой всё и затевалось.
   *
   * Прямые тесты выше ловят лишнее. Этот ловит расхождение наборов: если
   * редактор умеет узел, а валидатор его выбрасывает, сотрудник оформит список
   * и получит абзац — молча.
   */
  it('всё, что умеет редактор, переживает проверку без потерь', () => {
    const everything = doc([
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Заголовок' }],
      },
      {
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: 'Подзаголовок' }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'жирный', marks: [{ type: 'bold' }] },
          { type: 'text', text: 'курсив', marks: [{ type: 'italic' }] },
          {
            type: 'text',
            text: 'подчёркнутый',
            marks: [{ type: 'underline' }],
          },
          { type: 'text', text: 'зачёркнутый', marks: [{ type: 'strike' }] },
          { type: 'hardBreak' },
        ],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: 'первый' }],
              },
            ],
          },
        ],
      },
      {
        type: 'orderedList',
        content: [
          {
            type: 'listItem',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'раз' }] },
            ],
          },
        ],
      },
      {
        type: 'blockquote',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'цитата' }] },
        ],
      },
    ]);

    const clean = JSON.stringify(sanitizeReportDoc(everything));

    for (const kind of [
      'heading',
      'bulletList',
      'orderedList',
      'listItem',
      'blockquote',
      'hardBreak',
      'bold',
      'italic',
      'underline',
      'strike',
    ]) {
      expect(clean).toContain(kind);
    }
  });
});

describe('reportDocText', () => {
  it('собирает читаемый текст из блоков', () => {
    const text = reportDocText(
      sanitizeReportDoc(
        doc([
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'День' }],
          },
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'первый' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'второй' }],
                  },
                ],
              },
            ],
          },
        ]),
      ),
    );

    expect(text).toBe('День\nпервый\nвторой');
  });

  // Пустой абзац — это отсутствие отчёта, а не отчёт из разметки.
  it('пустая разметка считается пустым отчётом', () => {
    const empty = sanitizeReportDoc(
      doc([{ type: 'paragraph' }, { type: 'paragraph', content: [] }]),
    );

    expect(reportDocText(empty)).toBe('');
    expect(isEmptyReportDoc(empty)).toBe(true);
  });
});
