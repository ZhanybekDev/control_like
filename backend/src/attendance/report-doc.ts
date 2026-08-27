/**
 * КПД с форматированием: документ редактора, а НЕ HTML.
 *
 * Решение принято при реализации, вопреки первоначальному плану, и вот почему.
 * План предполагал хранить HTML и чистить его санитайзером на записи. Это
 * работает, но оставляет целый класс уязвимости живым: любой промах в белом
 * списке — исполнение чужого скрипта в сессии руководителя, который открыл
 * ленту. Плюс единственный поддерживаемый санитайзер тянет ESM-цепочку, которую
 * Jest этого проекта не разбирает.
 *
 * Здесь HTML не пересекает границу вообще. Сервер принимает дерево редактора,
 * прогоняет через белый список УЗЛОВ, а фронт рисует его React-компонентом.
 * `dangerouslySetInnerHTML` не нужен нигде — нечего вставлять. Это не смягчение
 * риска, а его отсутствие.
 *
 * Белый список ЗДЕСЬ и схема редактора на фронте — один и тот же набор. Что
 * редактор умеет набрать, а валидатор выбрасывает, исчезнет у сотрудника молча:
 * он оформит список, сохранит и увидит абзац. Пропавшее форматирование хуже
 * запрета, поэтому наборы держатся вместе и покрыты обратным тестом.
 */

/** Узлы-блоки, которые умеет набрать редактор. */
const BLOCKS = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
] as const;

/** Начертания текста. */
const MARKS = ['bold', 'italic', 'underline', 'strike'] as const;

/** Уровни заголовков: только два, как в белом списке редактора. */
const HEADING_LEVELS = [2, 3] as const;

export type ReportMark = (typeof MARKS)[number];

export interface ReportTextNode {
  type: 'text';
  text: string;
  marks?: ReportMark[];
}

export interface ReportBlockNode {
  type: (typeof BLOCKS)[number] | 'doc' | 'hardBreak';
  attrs?: { level?: number };
  content?: ReportNode[];
}

export type ReportNode = ReportTextNode | ReportBlockNode;

export interface ReportDoc {
  type: 'doc';
  content: ReportNode[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function cleanMarks(raw: unknown): ReportMark[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const marks = raw
    .map((mark) => (isRecord(mark) ? mark.type : undefined))
    .filter((type): type is ReportMark => MARKS.includes(type as ReportMark));
  return marks.length > 0 ? [...new Set(marks)] : undefined;
}

function cleanNode(raw: unknown): ReportNode | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') return null;

  if (raw.type === 'text') {
    // Текст остаётся текстом. Угловые скобки, кавычки и всё остальное доедут до
    // читателя как символы, потому что вставляться будут как символы.
    if (typeof raw.text !== 'string' || raw.text === '') return null;
    const marks = cleanMarks(raw.marks);
    return marks === undefined
      ? { type: 'text', text: raw.text }
      : { type: 'text', text: raw.text, marks };
  }

  if (raw.type === 'hardBreak') return { type: 'hardBreak' };

  if (!BLOCKS.includes(raw.type as (typeof BLOCKS)[number])) return null;

  const node: ReportBlockNode = { type: raw.type as ReportBlockNode['type'] };

  if (raw.type === 'heading') {
    const level = isRecord(raw.attrs) ? raw.attrs.level : undefined;
    node.attrs = {
      level: HEADING_LEVELS.includes(level as (typeof HEADING_LEVELS)[number])
        ? (level as number)
        : HEADING_LEVELS[0],
    };
  }

  const content = cleanContent(raw.content);
  if (content.length > 0) node.content = content;
  return node;
}

function cleanContent(raw: unknown): ReportNode[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(cleanNode).filter((node): node is ReportNode => node !== null);
}

/**
 * Привести документ к белому списку.
 *
 * Всё неизвестное выбрасывается молча — и это правильно: сюда попадает не то,
 * что человек набрал в редакторе, а то, что пришло по сети. Объяснять
 * подделанному запросу, какие узлы бывают, незачем.
 */
export function sanitizeReportDoc(raw: unknown): ReportDoc {
  const content = isRecord(raw) ? cleanContent(raw.content) : [];
  return { type: 'doc', content };
}

/**
 * Текст без форматирования.
 *
 * Нужен там, где разметке не место: проверка минимальной длины (по разметке
 * пустой абзац насчитал бы символы ни о чём) и выгрузка CSV, куда структура
 * приехала бы прямо в ячейку Excel.
 */
export function reportDocText(doc: ReportDoc): string {
  const lines: string[] = [];

  const walk = (nodes: ReportNode[], into: string[]): void => {
    for (const node of nodes) {
      if (node.type === 'text') {
        into.push(node.text);
        continue;
      }
      if (node.type === 'hardBreak') {
        into.push('\n');
        continue;
      }
      const own: string[] = [];
      walk(node.content ?? [], own);
      const text = own.join('').trim();
      if (text !== '') lines.push(text);
    }
  };

  walk(doc.content, []);
  return lines.join('\n').trim();
}

/** Пустой ли отчёт по существу, а не по объёму разметки. */
export function isEmptyReportDoc(doc: ReportDoc): boolean {
  return reportDocText(doc) === '';
}
