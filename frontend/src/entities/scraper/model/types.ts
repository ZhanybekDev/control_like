export type ScrapeTaskStatus = 'pending' | 'running' | 'completed' | 'failed'

export interface ScrapeTask {
  id: number
  hotWord: string
  status: ScrapeTaskStatus
  totalVideos: number
  processedVideos: number
  // 0-100.
  progress: number
  platform: string
  error: string | null
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ScrapedVideo {
  id: number
  taskId: number
  videoId: string
  shortcode: string | null
  // Raw Instagram CDN URL (not an SSI blob).
  previewUrl: string | null
  author: string
  description: string
  url: string | null
  publishedAt: string | null
  // bigint columns arrive as strings.
  views: string
  likes: string
  comments: string
  viralScore: number
  isViral: boolean
  isAd: boolean
  isKyrgyzstan: boolean
  createdAt: string
}

export interface CreateScrapeTaskPayload {
  hotWord: string
}
