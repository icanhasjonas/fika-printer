/**
 * Keep the printer quiet after a print.
 *
 * Jonas, 2026-11-29: the printer "seems to be forgetting" the no-beep setting. So the add-on
 * re-sends it (printer-commands `buzzer_off`):
 *   - every time the printer comes (back) online, which is when a power cut would have reset it
 *     (the keep-alive reports that transition, the first check after add-on start included);
 *   - once a day at DAILY_AT, when the café is closed, as a backstop.
 * The printer beeps once when it accepts the command, so the timer never fires during service.
 * At most one send per MIN_GAP_MS, so a flapping printer can't wear out its settings EEPROM.
 *
 * OFF BY DEFAULT since 0.7.3 (option `printer_no_beep`, Jonas 2026-12-01): the printer beeps for
 * every setting it saves, so each re-send (4 settings) beeped in the café on every reconnect and
 * add-on restart. Kept so it can be switched back on; the commands still go out by hand from /diag.
 */

import { isDailySlotDue } from "./hours";

export const DAILY_AT = "05:00";
export const DAILY_WINDOW_MS = 2 * 3_600_000; // 05:00-07:00, before Fika opens at 07:30
export const MIN_GAP_MS = 30 * 60_000;

export interface BeepGuardDeps {
  send(): Promise<{ ok: boolean; error?: string }>;
  timezone: string;
  now?: () => Date;
  log?: (msg: string) => void;
}

export class BeepGuard {
  lastSentAt: Date | null = null;
  lastError: string | null = null;
  private sending = false;
  private timer: Timer | null = null;
  private readonly now: () => Date;
  private readonly log: (m: string) => void;

  constructor(private readonly deps: BeepGuardDeps) {
    this.now = deps.now ?? (() => new Date());
    this.log = deps.log ?? console.log;
  }

  start(intervalMs = 60_000): void {
    this.timer = setInterval(() => void this.tick(), intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Keep-alive saw the printer come online. */
  onPrinterOnline(): Promise<void> {
    return this.apply("printer online");
  }

  /** Daily backstop. */
  async tick(): Promise<void> {
    if (isDailySlotDue(this.now(), this.lastSentAt ?? new Date(0), DAILY_AT, this.deps.timezone, DAILY_WINDOW_MS)) {
      await this.apply("daily");
    }
  }

  private async apply(reason: string): Promise<void> {
    const now = this.now();
    if (this.sending) return;
    if (reason !== "daily" && this.lastSentAt && now.getTime() - this.lastSentAt.getTime() < MIN_GAP_MS) return;
    this.sending = true;
    try {
      const r = await this.deps.send();
      if (r.ok) {
        this.lastSentAt = now;
        this.lastError = null;
        this.log(`[no-beep] sent no-beep settings to the printer (${reason})`);
      } else {
        this.lastError = r.error ?? "send failed";
        this.log(`[no-beep] could not send (${reason}): ${this.lastError}`);
      }
    } finally {
      this.sending = false;
    }
  }

  health(): { last_sent: string | null; last_error: string | null } {
    return { last_sent: this.lastSentAt?.toISOString() ?? null, last_error: this.lastError };
  }
}
