// Heuristic ad detection for a reel, ported from the source scraper. Pure — takes
// only the fields it scores so it is trivially testable.
const AD_KEYWORDS = [
  'sponsored',
  'ad',
  'partnership',
  'collab',
  '#ad',
  '#sponsored',
  'реклама',
  'партнёрство',
];

// Emoji ranges used to count "emoji spam" (a weak ad signal).
const EMOJI_REGEX =
  /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}]/gu;

const AD_SCORE_THRESHOLD = 40;

export interface AdSignals {
  caption: string;
  likes: number;
  ownerVerified: boolean;
}

export function detectAd({ caption, likes, ownerVerified }: AdSignals): {
  isAd: boolean;
  adScore: number;
} {
  const text = caption.toLowerCase();
  let adScore = 0;

  if (AD_KEYWORDS.some((keyword) => text.includes(keyword))) adScore += 40;

  const hashtagCount = (text.match(/#/g) ?? []).length;
  if (hashtagCount > 15) adScore += 20;

  const emojiCount = (text.match(EMOJI_REGEX) ?? []).length;
  if (emojiCount > 10) adScore += 10;

  // A short caption on a highly-liked post reads as a promo drop.
  if (text.length < 50 && likes > 10_000) adScore += 15;

  // Verified accounts pointing to a link/bio are usually running a campaign.
  if (ownerVerified && (text.includes('link') || text.includes('bio'))) {
    adScore += 15;
  }

  return {
    isAd: adScore >= AD_SCORE_THRESHOLD,
    adScore: Math.min(adScore, 100),
  };
}
