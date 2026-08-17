import type { Request } from 'express';
import { clientIp } from './client-ip';

const OFFICE_IP = '203.0.113.10';
const HOME_IP = '198.51.100.7';

// `null` означает «у соединения нет адреса». Через `undefined` это не выразить:
// значение по умолчанию подставляется и при явно переданном undefined.
const request = (
  headers: Record<string, string | string[]>,
  remoteAddress: string | null = HOME_IP,
): Request =>
  ({
    headers,
    socket: { remoteAddress: remoteAddress ?? undefined },
  }) as unknown as Request;

describe('clientIp', () => {
  it('берёт X-Real-IP — его ставит nginx и клиент на него не влияет', () => {
    expect(clientIp(request({ 'x-real-ip': OFFICE_IP }))).toBe(OFFICE_IP);
  });

  it('подделанный X-Forwarded-For не выдаёт себя за офис', () => {
    // nginx дописывает настоящий адрес СПРАВА, сохраняя присланное клиентом слева.
    // Берётся правый элемент, поэтому подделка не проходит и флаг foreign_ip остаётся.
    expect(
      clientIp(request({ 'x-forwarded-for': `${OFFICE_IP}, ${HOME_IP}` })),
    ).toBe(HOME_IP);
  });

  it('длинная подставная цепочка тоже сводится к адресу прокси', () => {
    const chain = `${OFFICE_IP}, 10.0.0.1, 172.16.0.9, ${HOME_IP}`;
    expect(clientIp(request({ 'x-forwarded-for': chain }))).toBe(HOME_IP);
  });

  it('X-Real-IP приоритетнее X-Forwarded-For', () => {
    expect(
      clientIp(
        request({
          'x-real-ip': HOME_IP,
          'x-forwarded-for': `${OFFICE_IP}, ${OFFICE_IP}`,
        }),
      ),
    ).toBe(HOME_IP);
  });

  it('без заголовков берёт адрес соединения', () => {
    expect(clientIp(request({}))).toBe(HOME_IP);
  });

  it('мусор в заголовках не доезжает до колонки INET', () => {
    // `unknown` в inet уронил бы вставку смены целиком.
    expect(
      clientIp(
        request({ 'x-real-ip': 'unknown', 'x-forwarded-for': 'not-an-ip' }),
      ),
    ).toBe(HOME_IP);
  });

  it('когда все источники мусорные — null, а не выдумка', () => {
    expect(clientIp(request({ 'x-real-ip': 'мусор' }, null))).toBeNull();
  });

  it('снимает префикс ::ffff: с IPv4', () => {
    // Иначе сравнение с офисным адресом никогда не совпадёт.
    expect(clientIp(request({}, `::ffff:${OFFICE_IP}`))).toBe(OFFICE_IP);
  });

  it('принимает IPv6', () => {
    expect(clientIp(request({ 'x-real-ip': '2001:db8::1' }))).toBe(
      '2001:db8::1',
    );
  });

  it('берёт первое значение, если заголовок пришёл массивом', () => {
    expect(clientIp(request({ 'x-real-ip': [OFFICE_IP, HOME_IP] }))).toBe(
      OFFICE_IP,
    );
  });
});
