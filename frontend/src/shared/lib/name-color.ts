/**
 * Цвет имени человека или кабинета в чате — один из восьми мягких цветов
 * темы (`--name-1…8` в `app/styles/index.css`), читаемых и в тёмной, и в
 * светлой теме. `inverse*` — для инвертированной поверхности (свой пузырь
 * `bg-primary`): там фон противоположной яркости.
 *
 * Классы выписаны целиком: Tailwind находит утилиты по тексту исходников, и
 * имя, собранное строкой из номера, он бы не увидел.
 */
const PALETTE = [
  {
    text: 'text-name-1',
    inverseText: 'text-name-1-inverse',
    border: 'border-name-1',
    inverseBorder: 'border-name-1-inverse',
    tile: 'bg-name-1/15 text-name-1',
  },
  {
    text: 'text-name-2',
    inverseText: 'text-name-2-inverse',
    border: 'border-name-2',
    inverseBorder: 'border-name-2-inverse',
    tile: 'bg-name-2/15 text-name-2',
  },
  {
    text: 'text-name-3',
    inverseText: 'text-name-3-inverse',
    border: 'border-name-3',
    inverseBorder: 'border-name-3-inverse',
    tile: 'bg-name-3/15 text-name-3',
  },
  {
    text: 'text-name-4',
    inverseText: 'text-name-4-inverse',
    border: 'border-name-4',
    inverseBorder: 'border-name-4-inverse',
    tile: 'bg-name-4/15 text-name-4',
  },
  {
    text: 'text-name-5',
    inverseText: 'text-name-5-inverse',
    border: 'border-name-5',
    inverseBorder: 'border-name-5-inverse',
    tile: 'bg-name-5/15 text-name-5',
  },
  {
    text: 'text-name-6',
    inverseText: 'text-name-6-inverse',
    border: 'border-name-6',
    inverseBorder: 'border-name-6-inverse',
    tile: 'bg-name-6/15 text-name-6',
  },
  {
    text: 'text-name-7',
    inverseText: 'text-name-7-inverse',
    border: 'border-name-7',
    inverseBorder: 'border-name-7-inverse',
    tile: 'bg-name-7/15 text-name-7',
  },
  {
    text: 'text-name-8',
    inverseText: 'text-name-8-inverse',
    border: 'border-name-8',
    inverseBorder: 'border-name-8-inverse',
    tile: 'bg-name-8/15 text-name-8',
  },
] as const

export type NameColor = (typeof PALETTE)[number]

/**
 * Цвет по id человека или кабинета: у одного id — всегда один цвет, у
 * соседних id — разные, поэтому в треде из нескольких людей цвета не
 * совпадают, пока их меньше восьми.
 */
export function nameColor(id: number): NameColor {
  const size = PALETTE.length
  return PALETTE[((id % size) + size) % size]
}
