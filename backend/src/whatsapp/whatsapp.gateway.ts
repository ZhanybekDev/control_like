// Public contract for the WhatsApp messaging gateway. Consumers (monitoring,
// controller) depend on this interface — never on the Baileys-backed
// implementation directly — so they stay testable without loading the socket
// stack, and the transport can be swapped without touching callers.

export interface BroadcastRecipient {
  // Stored contact phone in +996XXXXXXXXX form.
  phone: string;
  // Fully built, per-recipient message text (already personalized).
  text: string;
}

export interface BroadcastSummary {
  total: number;
  sent: number;
  failed: number;
  // Recipients skipped because the number is not registered on WhatsApp or the
  // phone is malformed.
  skipped: number;
  startedAt: string;
  finishedAt: string | null;
}

export interface WhatsappStatus {
  enabled: boolean;
  connected: boolean;
  // The paired sender number, when configured.
  number: string | null;
  lastBroadcast: BroadcastSummary | null;
}

export interface WhatsappGateway {
  status(): WhatsappStatus;
  isConnected(): boolean;
  // Queues recipients for throttled, sequential delivery and returns how many
  // were accepted into the queue (after applying the per-broadcast cap).
  enqueueBroadcast(recipients: BroadcastRecipient[]): number;
}

export const WHATSAPP_GATEWAY = Symbol('WHATSAPP_GATEWAY');
