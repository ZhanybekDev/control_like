// Minimal, permissive shapes for the dynamic Instagram hashtag-sections payload.
// Only the fields the scraper reads are typed; everything is optional because the
// API is untyped and varies by media kind. Used to narrow the raw envelope
// (`unknown[]`) without resorting to `any`.

export interface IgUser {
  username?: string;
  full_name?: string;
  is_verified?: boolean;
}

export interface IgMedia {
  id?: string | number;
  pk?: string | number;
  code?: string;
  shortcode?: string;
  media_type?: number;
  product_type?: string;
  taken_at?: number;
  created_time?: number;
  caption?: { text?: string } | null;
  caption_text?: string;
  like_count?: number;
  comment_count?: number;
  play_count?: number;
  view_count?: number;
  video_view_count?: number;
  reel_view_count?: number;
  views_count?: number;
  video_play_count?: number;
  video_versions?: Array<{ url?: string }>;
  video_url?: string;
  video_duration?: number;
  image_versions2?: { candidates?: Array<{ url?: string }> };
  thumbnail_src?: string;
  display_url?: string;
  user?: IgUser;
  location?: { name?: string; city?: string; address?: string } | null;
}

// A media may be wrapped once or twice under `.media`.
export interface IgMediaWrapper {
  media?: IgMedia | IgMediaWrapper;
}

export interface IgSection {
  layout_content?: {
    medias?: Array<IgMediaWrapper | IgMedia>;
    two_by_two_item?: { media?: IgMedia };
  };
  media?: IgMedia;
  items?: IgMedia[];
}

// Normalized reel the scraper persists.
export interface ParsedReel {
  videoId: string;
  shortcode: string;
  url: string | null;
  previewUrl: string | null;
  author: string;
  caption: string;
  views: number;
  likes: number;
  comments: number;
  location: string;
  ownerVerified: boolean;
  createdAt: string;
}
