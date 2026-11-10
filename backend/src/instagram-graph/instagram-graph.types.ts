// Ответы официального Instagram API (Instagram API with Instagram Login,
// graph.instagram.com) и их нормализованный вид. Сырые типы описывают только
// запрашиваемые поля: Graph отдаёт ровно то, что перечислено в `fields`, и
// опускает поле целиком, когда значения нет.

export type GraphMediaType = 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';

export interface RawGraphError {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
}

export interface RawGraphPaging {
  cursors?: { before?: string; after?: string };
  // Есть только когда за курсором ещё что-то лежит. Сам URL несёт access_token,
  // поэтому по нему не ходим и нигде его не печатаем — следующую страницу
  // собираем сами из `cursors.after`.
  next?: string;
}

export interface RawGraphList<T> {
  data?: T[];
  paging?: RawGraphPaging;
}

export interface RawGraphMe {
  id?: string;
  user_id?: string;
  username?: string;
}

export interface RawGraphProfile {
  id?: string;
  user_id?: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  follows_count?: number;
  media_count?: number;
}

export interface RawGraphChild {
  media_type?: GraphMediaType;
  media_url?: string;
  thumbnail_url?: string;
}

export interface RawGraphMedia {
  id?: string;
  shortcode?: string;
  permalink?: string;
  media_type?: GraphMediaType;
  media_url?: string;
  thumbnail_url?: string;
  timestamp?: string;
  caption?: string;
  comments_count?: number;
  children?: RawGraphList<RawGraphChild>;
}

export interface RawGraphComment {
  id?: string;
  text?: string;
  timestamp?: string;
  username?: string;
  from?: { id?: string; username?: string };
  replies?: RawGraphList<RawGraphComment>;
}

export interface RawGraphRefreshedToken {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
}

export interface GraphMe {
  // ID профессионального аккаунта Instagram (`user_id`), а не app-scoped `id`.
  userId: string;
  username: string;
}

// Профиль аккаунта компании для шапки страницы «Мониторинг». Счётчики —
// `null`, если Graph их не отдал (у аккаунта без прав на insights поля бывают
// пустыми), а не ноль: ноль подписчиков — это другая правда.
export interface GraphProfile {
  username: string;
  name: string | null;
  pictureUrl: string | null;
  followersCount: number | null;
  followsCount: number | null;
  mediaCount: number | null;
}

export interface GraphMediaChild {
  mediaType: GraphMediaType | null;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
}

export interface GraphMedia {
  id: string;
  shortcode: string;
  permalink: string;
  mediaType: GraphMediaType;
  mediaUrl: string | null;
  thumbnailUrl: string | null;
  // Время публикации; null — Graph поле не отдал.
  takenAt: Date | null;
  // null — Graph поле не отдал. Отличить «подписи нет» от «поле не пришло»
  // нельзя: Graph опускает поле в обоих случаях, поэтому null подпись не стирает.
  caption: string | null;
  // null — Graph поле не отдал; тогда счётчик не перезаписывается.
  commentsCount: number | null;
  children: GraphMediaChild[];
}

export interface GraphMediaPage {
  items: GraphMedia[];
  // Курсор следующей страницы; null — страниц больше нет.
  nextCursor: string | null;
}

// Комментарий или ответ на комментарий: для «кто прокомментировал» они
// равноправны, поэтому клиент отдаёт их одним плоским списком.
export interface GraphComment {
  id: string;
  username: string;
  text: string;
  // ISO 8601 из Graph как есть; в unix-секунды переводит потребитель.
  timestamp: string;
}

export interface GraphRefreshedToken {
  accessToken: string;
  // Срок жизни нового токена в секундах.
  expiresIn: number;
}
