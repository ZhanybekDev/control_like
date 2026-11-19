import type { DocRow, RosterDocument } from '../model/roster-draft'

/** Подписи документа на языке сайта. */
export interface RosterDocxLabels {
  heading: string
  date: string
  number: string
  fullName: string
  position: string
  phone: string
  note: string
  left: string
  joined: string
}

/** Пустых строк в пустой таблице «Выбыли» / «Добавились» — дописать от руки. */
const BLANK_ROWS = 3
const FONT = 'Times New Roman'
const FONT_SIZE = 24
const REVOKE_DELAY_MS = 60_000

/**
 * Состав ПССИ в Word по списку с правками старшего: актуальный состав с
 * колонкой «Примечание» (командировки, новые сотрудники), выбывшие и
 * добавленные. Пустая таблица остаётся с пустыми строками — дописать от
 * руки. `docx` грузится только по нажатию — в общий бандл не идёт.
 */
export async function buildRosterDocx(
  pssiName: string,
  content: RosterDocument,
  labels: RosterDocxLabels,
): Promise<Blob> {
  const {
    AlignmentType,
    Document,
    HeadingLevel,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx')

  const cell = (text: string, bold = false): InstanceType<typeof TableCell> =>
    new TableCell({
      children: [
        new Paragraph({
          children: [new TextRun({ text, bold, font: FONT, size: FONT_SIZE })],
        }),
      ],
    })
  const row = (values: readonly string[], bold = false) =>
    new TableRow({ children: values.map((value) => cell(value, bold)) })
  const table = (header: readonly string[], rows: readonly (readonly string[])[]) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [row(header, true), ...rows.map((values) => row(values))],
    })
  const heading = (text: string) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 360, after: 120 },
      children: [new TextRun({ text, font: FONT })],
    })
  const numbered = (rows: readonly DocRow[], withNote: boolean): string[][] =>
    rows.length === 0
      ? Array.from({ length: BLANK_ROWS }, (_, index) =>
          [`${index + 1}`, '', '', '', ...(withNote ? [''] : [])],
        )
      : rows.map((person, index) => [
          `${index + 1}`,
          person.fullName,
          person.position,
          person.phone,
          ...(withNote ? [person.note] : []),
        ])
  const columns = [labels.number, labels.fullName, labels.position, labels.phone]

  const file = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: labels.heading, font: FONT })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 240 },
            children: [
              new TextRun({ text: pssiName, bold: true, font: FONT, size: FONT_SIZE }),
              new TextRun({ text: ` · ${labels.date}`, font: FONT, size: FONT_SIZE }),
            ],
          }),
          table([...columns, labels.note], numbered(content.current, true)),
          heading(labels.left),
          table(columns, numbered(content.left, false)),
          heading(labels.joined),
          table(columns, numbered(content.joined, false)),
        ],
      },
    ],
  })
  return Packer.toBlob(file)
}

/** Отдать файл браузеру на сохранение. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Сразу после click() Safari ещё читает файл — освобождаем с запасом.
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}
