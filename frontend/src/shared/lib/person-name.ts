// Кыргызское отчество пишется двумя словами: «Асан уулу», «Асан кызы». Второе
// слово — не имя, и инициалом «у.» оно не становится.
const PATRONYMIC_PARTICLES = new Set(['уулу', 'кызы'])

/**
 * «Осмонова Айгуль Мелисовна» → «А. М. Осмонова»: фамилия целиком, имя и
 * отчество — инициалами. В карточках ФИО хранится с фамилии; одно слово
 * (логин, имя без фамилии) остаётся как есть.
 */
export function shortPersonName(fullName: string): string {
  const [surname, ...rest] = fullName.trim().split(/\s+/).filter(Boolean)
  if (surname === undefined) return ''
  const initials = rest
    .filter((word) => !PATRONYMIC_PARTICLES.has(word.toLowerCase()))
    .map((word) => `${word[0].toUpperCase()}.`)
  return initials.length === 0 ? surname : `${initials.join(' ')} ${surname}`
}
