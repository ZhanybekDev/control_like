/**
 * Имена событий сокета — контракт с фронтендом
 * (`frontend/src/shared/api/realtime-events.ts` повторяет их буквально).
 */
export const ServerEvent = {
  MessageNew: 'message:new',
  MessageUpdated: 'message:updated',
  ReadUpdated: 'read:updated',
  Typing: 'typing',
  AttachmentUpdated: 'attachment:updated',
  Presence: 'presence',
  CabinetsChanged: 'cabinets:changed',
  AccessChanged: 'chat:access',
  ObservedRoomChanged: 'chat:observed-room',
  TaskUpdated: 'task:updated',
  NotificationNew: 'notification:new',
  NotificationRead: 'notification:read',
} as const;

export const ClientEvent = {
  Typing: 'typing',
  Focus: 'focus',
  Visibility: 'visibility',
} as const;
