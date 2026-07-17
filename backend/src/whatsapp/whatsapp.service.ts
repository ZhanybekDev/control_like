import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type WASocket,
} from 'baileys';
import pino from 'pino';
import { toString as renderQrToString } from 'qrcode';
import {
  type BroadcastRecipient,
  type BroadcastSummary,
  type WhatsappGateway,
  type WhatsappStatus,
} from './whatsapp.gateway';
import { capRecipients, phoneToJid, randomDelayMs } from './whatsapp.util';

const DEFAULT_MIN_DELAY_MS = 4_000;
const DEFAULT_MAX_DELAY_MS = 12_000;
const DEFAULT_MAX_PER_BROADCAST = 50;
const DEFAULT_AUTH_DIR = '.whatsapp-auth';
// Backoff between reconnect attempts so a failing socket does not hammer
// WhatsApp's servers in a tight loop.
const RECONNECT_DELAY_MS = 3_000;
// How long the socket waits for the QR/pairing code to be used before timing
// out — generous so a hand-entered pairing code does not expire prematurely.
const PAIRING_WINDOW_MS = 300_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function disconnectStatusCode(error: unknown): number | undefined {
  return (error as { output?: { statusCode?: number } } | undefined)?.output
    ?.statusCode;
}

// Baileys-backed WhatsApp transport. Mirrors the TelegramBotService pattern:
// the external client lives in the NestJS lifecycle, is opt-in via env, and its
// socket wiring is verified manually (the testable logic is extracted into
// whatsapp.util). Sends are throttled through a sequential anti-ban queue.
@Injectable()
export class WhatsappService
  implements WhatsappGateway, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(WhatsappService.name);

  private readonly enabled: boolean;
  private readonly authDir: string;
  private readonly number: string | null;
  private readonly usePairingCode: boolean;
  private readonly minDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly maxPerBroadcast: number;

  private sock?: WASocket;
  private connected = false;
  private connecting = false;
  private destroyed = false;
  private pairingRequested = false;
  private reconnectTimer?: ReturnType<typeof setTimeout>;

  private readonly queue: BroadcastRecipient[] = [];
  private processing = false;
  private lastBroadcast: BroadcastSummary | null = null;

  constructor(private readonly config: ConfigService) {
    this.enabled = this.config.get<string>('WHATSAPP_ENABLED') === 'true';
    this.authDir =
      this.config.get<string>('WHATSAPP_AUTH_DIR') ?? DEFAULT_AUTH_DIR;
    this.number = this.config.get<string>('WHATSAPP_NUMBER') ?? null;
    // Pairing-code login (enter an 8-char code in WhatsApp) is the default when
    // a sender number is configured — it suits headless pairing far better than
    // a QR that rotates every ~20s. Falls back to QR when no number is set.
    const pairingRaw = this.config.get<string>('WHATSAPP_PAIRING_CODE');
    this.usePairingCode =
      pairingRaw !== undefined ? pairingRaw === 'true' : this.number !== null;
    this.minDelayMs = this.numberEnv(
      'WHATSAPP_MIN_DELAY_MS',
      DEFAULT_MIN_DELAY_MS,
    );
    this.maxDelayMs = this.numberEnv(
      'WHATSAPP_MAX_DELAY_MS',
      DEFAULT_MAX_DELAY_MS,
    );
    this.maxPerBroadcast = this.numberEnv(
      'WHATSAPP_MAX_PER_BROADCAST',
      DEFAULT_MAX_PER_BROADCAST,
    );
  }

  onModuleInit(): void {
    if (!this.enabled) {
      this.logger.warn(
        'WHATSAPP_ENABLED is not "true" — WhatsApp gateway is disabled.',
      );
      return;
    }
    void this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.destroyed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.sock) {
      this.sock.end(undefined);
    }
    await Promise.resolve();
  }

  status(): WhatsappStatus {
    return {
      enabled: this.enabled,
      connected: this.connected,
      number: this.number,
      lastBroadcast: this.lastBroadcast,
    };
  }

  isConnected(): boolean {
    return this.connected;
  }

  enqueueBroadcast(recipients: BroadcastRecipient[]): number {
    const capped = capRecipients(recipients, this.maxPerBroadcast);
    if (capped.length === 0) return 0;

    if (this.processing && this.lastBroadcast) {
      this.lastBroadcast.total += capped.length;
    } else {
      this.lastBroadcast = {
        total: capped.length,
        sent: 0,
        failed: 0,
        skipped: 0,
        startedAt: new Date().toISOString(),
        finishedAt: null,
      };
    }

    this.queue.push(...capped);
    void this.processQueue();
    return capped.length;
  }

  private numberEnv(key: string, fallback: number): number {
    const raw = this.config.get<string>(key);
    if (raw === undefined) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  private async connect(): Promise<void> {
    if (this.connecting || this.destroyed) return;
    this.connecting = true;
    this.pairingRequested = false;
    try {
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      // Pin the current WhatsApp Web protocol version — an outdated hardcoded
      // version is rejected by the server and closes the socket before a QR is
      // ever emitted.
      const { version } = await fetchLatestBaileysVersion();
      this.logger.log(
        `Starting WhatsApp socket (WA Web v${version.join('.')}).`,
      );
      const sock = makeWASocket({
        version,
        auth: state,
        browser: Browsers.macOS('Desktop'),
        logger: pino({ level: 'silent' }),
        // Keep the pairing window open long enough to enter the code by hand
        // instead of timing out (408) after the default ~60s.
        qrTimeout: PAIRING_WINDOW_MS,
      });
      this.sock = sock;

      sock.ev.on('creds.update', () => void saveCreds());
      sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        if (qr) {
          if (
            this.usePairingCode &&
            this.number &&
            !sock.authState.creds.registered
          ) {
            // Request the pairing code once per socket — the qr event means the
            // server is ready to issue one.
            if (!this.pairingRequested) {
              this.pairingRequested = true;
              void this.requestPairingCode(sock);
            }
          } else {
            void this.renderQr(qr);
          }
        }
        if (connection === 'open') {
          this.connected = true;
          this.logger.log(
            `WhatsApp connected${this.number ? ` (${this.number})` : ''}.`,
          );
        } else if (connection === 'close') {
          this.connected = false;
          this.handleClose(lastDisconnect?.error);
        }
      });
    } catch (error) {
      this.logger.error('Failed to start WhatsApp socket', error as Error);
      this.scheduleReconnect();
    } finally {
      this.connecting = false;
    }
  }

  private handleClose(error: unknown): void {
    const statusCode = disconnectStatusCode(error);
    if (statusCode === DisconnectReason.loggedOut) {
      this.logger.error(
        `WhatsApp session logged out — delete "${this.authDir}" and re-pair by scanning a new QR.`,
      );
      return;
    }
    this.logger.warn(
      `WhatsApp connection closed (code ${statusCode ?? 'unknown'}) — reconnecting…`,
    );
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connect();
    }, RECONNECT_DELAY_MS);
  }

  private async requestPairingCode(sock: WASocket): Promise<void> {
    if (!this.number) return;
    const digits = this.number.replace(/\D/g, '');
    try {
      const code = await sock.requestPairingCode(digits);
      const pretty = code.match(/.{1,4}/g)?.join('-') ?? code;
      this.logger.log(
        `WhatsApp pairing code for ${this.number}: ${pretty} ` +
          '— in WhatsApp: Связанные устройства → Привязка устройства → ' +
          'Привязать по номеру телефона.',
      );
    } catch (error) {
      this.logger.error(
        'Failed to request WhatsApp pairing code',
        error as Error,
      );
    }
  }

  private async renderQr(qr: string): Promise<void> {
    try {
      const ascii = await renderQrToString(qr, {
        type: 'terminal',
        small: true,
      });
      this.logger.log(
        `Scan this QR with WhatsApp on the sender phone to pair:\n${ascii}`,
      );
      // Raw payload too — lets the QR be regenerated as an image for headless
      // pairing (no live TTY). It is a short-lived pairing token, not a secret.
      this.logger.log(`WhatsApp pairing QR payload: ${qr}`);
    } catch (error) {
      // QR rendering must never crash the socket/process — fall back to logging
      // the raw payload so it can still be turned into a QR elsewhere.
      this.logger.error('Failed to render WhatsApp QR', error as Error);
      this.logger.warn(`WhatsApp pairing QR payload: ${qr}`);
    }
  }

  private async processQueue(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    try {
      while (this.queue.length > 0) {
        if (!this.connected) {
          // Lost the connection mid-run: do not silently pretend the rest were
          // sent — count them as skipped and stop so the status is honest.
          if (this.lastBroadcast)
            this.lastBroadcast.skipped += this.queue.length;
          this.queue.length = 0;
          this.logger.warn(
            'WhatsApp disconnected during broadcast — remaining recipients skipped.',
          );
          break;
        }

        const recipient = this.queue.shift();
        if (!recipient) break;
        await this.deliver(recipient);

        if (this.queue.length > 0) {
          await sleep(randomDelayMs(this.minDelayMs, this.maxDelayMs));
        }
      }
    } finally {
      this.processing = false;
      if (this.lastBroadcast && this.queue.length === 0) {
        this.lastBroadcast.finishedAt = new Date().toISOString();
      }
    }
  }

  private async deliver(recipient: BroadcastRecipient): Promise<void> {
    const summary = this.lastBroadcast;
    const jid = phoneToJid(recipient.phone);
    if (!jid || !this.sock) {
      if (summary) summary.skipped += 1;
      return;
    }
    try {
      const result = (await this.sock.onWhatsApp(jid))?.[0];
      if (!result?.exists) {
        if (summary) summary.skipped += 1;
        this.logger.warn(`${recipient.phone} is not on WhatsApp — skipped.`);
        return;
      }
      await this.sock.sendMessage(jid, { text: recipient.text });
      if (summary) summary.sent += 1;
    } catch (error) {
      if (summary) summary.failed += 1;
      this.logger.error(
        `Failed to send WhatsApp message to ${recipient.phone}`,
        error as Error,
      );
    }
  }
}
