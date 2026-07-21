// Strong Kyrgyzstan markers — presence anywhere in the text is decisive.
const STRONG_MARKERS = [
  'кыргыз',
  'киргиз',
  'kyrgyz',
  'бишкек',
  'bishkek',
  'джалал-абад',
  'жалал-абад',
  'каракол',
  'karakol',
  'нарын',
  'naryn',
  'талас',
  'talas',
  'баткен',
  'batken',
  'токмок',
  'tokmok',
  'узген',
  'кызыл-кия',
  'кара-балта',
  '.kg',
];

// Short/ambiguous markers — only count when they appear as a standalone token
// (e.g. "ош" the city, not embedded in another word).
const EXACT_TOKENS = new Set(['ош', 'osh', 'kg', 'кр']);

// Heuristic: does the caption/location relate to Kyrgyzstan? Ported from the
// source scraper (relevant to SSI's Kyrgyzstan context). Pure and testable.
export function isKyrgyzstanRelated(text: string): boolean {
  const t = (text ?? '').toLowerCase();
  if (STRONG_MARKERS.some((marker) => t.includes(marker))) return true;
  return t.split(/[^a-zа-яё0-9]+/i).some((token) => EXACT_TOKENS.has(token));
}
