/**
 * Путь к треду с кабинетом на сайте: `/chats/3`, `/chats/7%D0%B0`.
 *
 * В адресе номер кабинета, а не id: `/chats/1` — это кабинет № 1, как его
 * называют люди. Номер уникален, но его можно сменить, поэтому сохранённые
 * ссылки переписываются вместе с номером (`CabinetsService.update`).
 */
export function chatLink(cabinetNumber: string): string {
  return `/chats/${encodeURIComponent(cabinetNumber)}`;
}

/** Номер кабинета из пути треда; null — это путь не к треду (задача и т.п.). */
export function cabinetNumberOfChatLink(link: string): string | null {
  const match = /^\/chats\/([^/?#]+)$/.exec(link);
  return match ? decodeURIComponent(match[1]) : null;
}
