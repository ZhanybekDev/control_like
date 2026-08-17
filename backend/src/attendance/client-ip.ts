import { isIP } from 'node:net';
import type { Request } from 'express';

/**
 * IP сотрудника с учётом того, что перед backend стоит nginx.
 *
 * Порядок источников выбран так, чтобы адрес нельзя было подделать заголовком:
 *
 *  1. `X-Real-IP` — nginx проекта перезаписывает его целиком (`$remote_addr`),
 *     клиент на него не влияет.
 *  2. Крайний **правый** элемент `X-Forwarded-For` — именно его дописал прокси.
 *     Слева в этой цепочке лежит то, что прислал сам клиент: `$proxy_add_x_forwarded_for`
 *     сохраняет присланное значение и дописывает настоящий адрес справа. Доверять
 *     началу цепочки нельзя — иначе сотрудник из дома отправил бы офисный адрес и снял
 *     бы с себя флаг foreign_ip.
 *  3. Адрес соединения — когда backend работает без прокси (локальная разработка).
 *
 * Непарсящееся значение отбрасывается: строка вроде `unknown` в колонке INET уронила бы
 * вставку смены целиком.
 */
export function clientIp(request: Request): string | null {
  const candidates: string[] = [];

  const realIp = header(request, 'x-real-ip');
  if (realIp !== null) candidates.push(realIp);

  const forwarded = header(request, 'x-forwarded-for');
  if (forwarded !== null) {
    const hops = forwarded
      .split(',')
      .map((hop) => hop.trim())
      .filter((hop) => hop !== '');
    if (hops.length > 0) candidates.push(hops[hops.length - 1]);
  }

  if (typeof request.socket?.remoteAddress === 'string') {
    candidates.push(request.socket.remoteAddress);
  }

  for (const candidate of candidates) {
    const normalized = normalize(candidate);
    if (isIP(normalized) !== 0) return normalized;
  }
  return null;
}

function header(request: Request, name: string): string | null {
  const raw = request.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

// Node отдаёт IPv4-адреса через IPv6-сокет как ::ffff:203.0.113.10; в колонку INET
// такой префикс попадать не должен, иначе сравнение с офисным адресом не совпадёт.
function normalize(value: string): string {
  return value.startsWith('::ffff:') ? value.slice('::ffff:'.length) : value;
}
