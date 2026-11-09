import type { MonitoredPostMediaType } from './entities/monitored-post.entity';

// Общие правила строки мониторинга для MonitoringService и
// MonitoringGraphService. Отдельный файл, а не экспорт из monitoring.service:
// MonitoringService сам зависит от MonitoringGraphService, и обратный импорт
// замкнул бы цикл.

export function mediaTypeFromUrl(url: string): MonitoredPostMediaType {
  return /\/reels?\//.test(url) ? 'reel' : 'post';
}

// Canonical web URL for a shortcode. Reels keep the /reel/ path so the link
// opens the reel player; everything else uses /p/.
export function buildPostUrl(
  shortcode: string,
  mediaType: MonitoredPostMediaType,
): string {
  const segment = mediaType === 'reel' ? 'reel' : 'p';
  return `https://www.instagram.com/${segment}/${shortcode}/`;
}
