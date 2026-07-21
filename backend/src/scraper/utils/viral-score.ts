// A reel above this score is flagged "viral" (`isViral`). Ported from the source
// scraper; used as the single source of truth (the source inconsistently used
// both 1000 and 50 — we standardise on the meaningful engagement threshold).
export const VIRAL_THRESHOLD = 1000;

// Viral score from raw metrics + post age. Combines engagement rate, view
// velocity, a 7-day time-decay, and a log-smoothed popularity bonus, so a fresh
// reel gaining fast outranks an old one with more absolute views.
export function calculateViralScore(
  views: number,
  likes: number,
  comments: number,
  publishedAtIso: string,
): number {
  if (views <= 0) return 0;

  const published = new Date(publishedAtIso).getTime();
  const hoursAge = Math.max((Date.now() - published) / 3_600_000, 0.5);

  const engagementRate = (likes + comments * 3) / views;
  const viewVelocity = views / hoursAge;
  const agePenalty = 1 / (1 + hoursAge / 168); // 168h = 7 days
  const popularityBonus = Math.log10(views + 1);

  const score =
    engagementRate * 10_000 +
    Math.log10(viewVelocity + 1) * 3_000 +
    agePenalty * 2_000 +
    popularityBonus * 200;

  return Math.round(score);
}

export function isViralScore(score: number): boolean {
  return score > VIRAL_THRESHOLD;
}
