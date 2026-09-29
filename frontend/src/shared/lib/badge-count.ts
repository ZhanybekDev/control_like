// Больше этого бейдж не считает: «99+» читается с одного взгляда, а «3031»
// только раздвигает кружок.
const BADGE_CAP = 99

/** Число на красном бейдже — непрочитанное, ждущее, уведомления. */
export function badgeCount(count: number): string {
  return count > BADGE_CAP ? `${BADGE_CAP}+` : String(count)
}
