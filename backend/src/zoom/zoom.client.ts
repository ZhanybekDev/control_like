import { Injectable } from '@nestjs/common';
import { ZoomApiError } from './zoom.errors';

/** Ключи служебного приложения Zoom (Server-to-Server OAuth). */
export interface ZoomCredentials {
  accountId: string;
  clientId: string;
  clientSecret: string;
}

export interface ZoomMeeting {
  id: string;
  /** 2 — разовая запланированная; 1 — мгновенная; 3, 8 — повторяющиеся; 4 — PMI. */
  type: number;
  topic: string;
  startTime: Date | null;
  durationMinutes: number;
}

export interface ZoomRegistrantInput {
  email: string;
  firstName: string;
}

export interface ZoomRegistrant {
  email: string;
  registrantId: string;
  joinUrl: string;
}

const API = 'https://api.zoom.us/v2';
const OAUTH = 'https://zoom.us/oauth/token';
const REQUEST_TIMEOUT_MS = 20_000;
// Токен живёт час; берём новый за минуту до конца, чтобы не поймать 401 в пути.
const TOKEN_MARGIN_MS = 60_000;
// Ограничение Zoom на пакетную регистрацию.
const BATCH_SIZE = 30;
const REPORT_PAGE_SIZE = 300;

interface RawMeeting {
  id: number | string;
  type: number;
  topic?: string;
  start_time?: string;
  duration?: number;
}

/**
 * Zoom API: встреча, регистрация участников, отчёт об участниках.
 *
 * Ключи передаются в каждый вызов — клиент ничего не хранит, кроме токена
 * доступа, кэшированного до его истечения (на пару ключей).
 */
@Injectable()
export class ZoomClient {
  private readonly tokens = new Map<
    string,
    { token: string; expiresAt: number }
  >();

  /** Проверка ключей: кому принадлежит аккаунт. */
  async getMe(creds: ZoomCredentials): Promise<{ email: string | null }> {
    const raw = await this.call<{ email?: string }>(creds, 'GET', '/users/me');
    return { email: raw.email ?? null };
  }

  async getMeeting(creds: ZoomCredentials, id: string): Promise<ZoomMeeting> {
    const raw = await this.call<RawMeeting>(creds, 'GET', `/meetings/${id}`);
    return {
      id: String(raw.id),
      type: raw.type,
      topic: raw.topic ?? '',
      startTime: raw.start_time ? new Date(raw.start_time) : null,
      durationMinutes: raw.duration ?? 0,
    };
  }

  /** Регистрация с автоодобрением, без писем регистрантам. */
  async enableRegistration(creds: ZoomCredentials, id: string): Promise<void> {
    await this.call(creds, 'PATCH', `/meetings/${id}`, {
      settings: {
        approval_type: 0,
        registrants_confirmation_email: false,
        registrants_email_notification: false,
      },
    });
  }

  async addRegistrants(
    creds: ZoomCredentials,
    id: string,
    people: readonly ZoomRegistrantInput[],
  ): Promise<ZoomRegistrant[]> {
    const result: ZoomRegistrant[] = [];
    for (let from = 0; from < people.length; from += BATCH_SIZE) {
      const batch = people.slice(from, from + BATCH_SIZE);
      const raw = await this.call<{
        registrants?: {
          email: string;
          registrant_id: string;
          join_url: string;
        }[];
      }>(creds, 'POST', `/meetings/${id}/batch_registrants`, {
        auto_approve: true,
        registrants_confirmation_email: false,
        registrants: batch.map((p) => ({
          email: p.email,
          first_name: p.firstName,
        })),
      });
      for (const row of raw.registrants ?? []) {
        result.push({
          email: row.email,
          registrantId: row.registrant_id,
          joinUrl: row.join_url,
        });
      }
    }
    return result;
  }

  async addRegistrant(
    creds: ZoomCredentials,
    id: string,
    person: ZoomRegistrantInput,
  ): Promise<ZoomRegistrant> {
    const raw = await this.call<{ registrant_id: string; join_url: string }>(
      creds,
      'POST',
      `/meetings/${id}/registrants`,
      { email: person.email, first_name: person.firstName },
    );
    return {
      email: person.email,
      registrantId: raw.registrant_id,
      joinUrl: raw.join_url,
    };
  }

  /**
   * Участники прошедшей встречи; `registrantId` пуст у вошедших не по личной
   * ссылке.
   *
   * С окном — по всем сеансам, начавшимся в нём: отчёт по номеру встречи
   * Zoom отдаёт только последний сеанс, а хост мог запускать встречу
   * накануне или перезапускать её. Сеансов Zoom не знает — по номеру.
   */
  async listParticipants(
    creds: ZoomCredentials,
    id: string,
    window?: { from: Date; to: Date },
  ): Promise<{ registrantId: string | null }[]> {
    if (window === undefined) return this.sessionParticipants(creds, id);
    let sessions: string[];
    try {
      const raw = await this.call<{
        meetings?: { uuid: string; start_time?: string }[];
      }>(creds, 'GET', `/past_meetings/${id}/instances`);
      sessions = (raw.meetings ?? [])
        .filter((m) => {
          const start = m.start_time ? new Date(m.start_time).getTime() : NaN;
          return start >= window.from.getTime() && start <= window.to.getTime();
        })
        .map((m) => sessionPath(m.uuid));
    } catch (error) {
      if (!(error instanceof ZoomApiError) || error.status !== 404) throw error;
      sessions = [id];
    }
    const rows: { registrantId: string | null }[] = [];
    for (const session of sessions) {
      rows.push(...(await this.sessionParticipants(creds, session)));
    }
    return rows;
  }

  private async sessionParticipants(
    creds: ZoomCredentials,
    id: string,
  ): Promise<{ registrantId: string | null }[]> {
    const rows: { registrantId: string | null }[] = [];
    let pageToken = '';
    do {
      const query = new URLSearchParams({
        page_size: String(REPORT_PAGE_SIZE),
        // На каждой странице: без параметра Zoom отдаёт поле только на первой.
        include_fields: 'registrant_id',
      });
      if (pageToken !== '') query.set('next_page_token', pageToken);
      const raw = await this.call<{
        participants?: { registrant_id?: string | null }[];
        next_page_token?: string;
      }>(
        creds,
        'GET',
        `/report/meetings/${id}/participants?${query.toString()}`,
      );
      for (const p of raw.participants ?? []) {
        rows.push({ registrantId: p.registrant_id ? p.registrant_id : null });
      }
      pageToken = raw.next_page_token ?? '';
    } while (pageToken !== '');
    return rows;
  }

  private async call<T>(
    creds: ZoomCredentials,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    try {
      return await this.send<T>(creds, method, path, body);
    } catch (error) {
      // Токен могли отозвать раньше срока — одна попытка со свежим.
      if (error instanceof ZoomApiError && error.status === 401) {
        this.tokens.delete(tokenKey(creds));
        return this.send<T>(creds, method, path, body);
      }
      throw error;
    }
  }

  private async send<T>(
    creds: ZoomCredentials,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const token = await this.accessToken(creds);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return request<T>(`${API}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  private async accessToken(creds: ZoomCredentials): Promise<string> {
    const key = tokenKey(creds);
    const cached = this.tokens.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.token;
    const query = new URLSearchParams({
      grant_type: 'account_credentials',
      account_id: creds.accountId,
    });
    const basic = Buffer.from(
      `${creds.clientId}:${creds.clientSecret}`,
    ).toString('base64');
    const raw = await request<{ access_token: string; expires_in: number }>(
      `${OAUTH}?${query.toString()}`,
      { method: 'POST', headers: { Authorization: `Basic ${basic}` } },
    );
    this.tokens.set(key, {
      token: raw.access_token,
      expiresAt: Date.now() + raw.expires_in * 1000 - TOKEN_MARGIN_MS,
    });
    return raw.access_token;
  }
}

/** UUID сеанса в пути: с «/» в начале или «//» внутри Zoom требует двойного кодирования. */
function sessionPath(uuid: string): string {
  const once = encodeURIComponent(uuid);
  return uuid.startsWith('/') || uuid.includes('//')
    ? encodeURIComponent(once)
    : once;
}

function tokenKey(creds: ZoomCredentials): string {
  return `${creds.accountId}:${creds.clientId}:${creds.clientSecret}`;
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    text = await response.text();
  } catch (error) {
    throw new ZoomApiError(
      0,
      null,
      `Zoom недоступен: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  let parsed: unknown = null;
  if (text !== '') {
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ZoomApiError(
        response.status,
        null,
        `нечитаемый ответ Zoom (HTTP ${response.status})`,
      );
    }
  }
  if (!response.ok) {
    const raw = (parsed ?? {}) as {
      code?: number;
      message?: string;
      error?: string;
      reason?: string;
    };
    throw new ZoomApiError(
      response.status,
      raw.code ?? raw.error ?? null,
      raw.message ?? raw.reason ?? `HTTP ${response.status}`,
    );
  }
  return parsed as T;
}
