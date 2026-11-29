/**
 * Daily password for a password SSID (at Fika: `🍪`, the no-login guest network).
 *
 * Every night at `time` (site-local) the SSID gets a new passphrase from PHRASES:
 * legendary lines, all lowercase, letters and spaces only, so anyone can type them.
 * The controller is the source of truth for what is live. The state file only
 * remembers when we last rotated and which phrases were used lately, so a phrase
 * does not come back within RECENT_WINDOW rotations.
 *
 * A missed rotation (add-on down at 05:00) is caught up only within CATCH_UP_MS of
 * the slot, so an afternoon restart never kicks guests off mid-session.
 */

import { existsSync, readFileSync, writeFileSync } from "fs";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import type { Wlan } from "./unifi";
import { isDailySlotDue, lastSlot, nextSlot } from "./hours";

export { lastSlot, nextSlot };

/** Lowercase letters and single spaces only, 8-40 chars (tested). No words that want an apostrophe. */
export const PHRASES = [
  "hello world",
  "correct horse battery staple",
  "the cake is a lie",
  "hack the planet",
  "there is no spoon",
  "open sesame",
  "swordfish",
  "shall we play a game",
  "all your base are belong to us",
  "never gonna give you up",
  "speak friend and enter",
  "you shall not pass",
  "i am groot",
  "use the force",
  "may the froth be with you",
  "resistance is futile",
  "live long and prosper",
  "to infinity and beyond",
  "do a barrel roll",
  "the dude abides",
  "more cowbell",
  "wax on wax off",
  "abracadabra",
  "cowabunga",
  "trust no one",
  "here be dragons",
  "winter is coming",
  "show me the money",
  "life finds a way",
  "game over man",
  "press start to play",
  "the princess is in another castle",
  "sudo make me a coffee",
  "turn it off and on again",
  "keep calm and carry on",
  "espresso yourself",
  "but first coffee",
  "decaf is a lie",
  "cookie monster",
  "c is for cookie",
  "me want cookie",
  "one does not simply",
  "inconceivable",
  "as you wish",
  "just keep swimming",
  "hakuna matata",
  "the truth is out there",
  "we need a bigger boat",
  "houston we have a problem",
  "bond james bond",
  "elementary my dear watson",
  "to the batmobile",
  "i feel the need for speed",
  "hasta la vista baby",
  "say hello to my little friend",
  "nobody expects the spanish inquisition",
  "i am your father",
  "the answer is forty two",
  "so long and thanks for all the fish",
  "one ring to rule them all",
  "my precious",
  "up up down down left right",
  "bean me up scotty",
  "more coffee please",
];

/** A phrase is not reused within this many rotations (~a month). */
export const RECENT_WINDOW = 30;
/** How long after the slot a missed rotation may still run: 05:00 + 2h, before Fika opens at 07:30. */
export const CATCH_UP_MS = 2 * 3_600_000;

/** Pick a phrase that is not in `avoid` (current first, then recent). Never returns avoid[0]. */
export function pickNext(phrases: string[], avoid: string[], random: () => number = Math.random): string {
  const fresh = phrases.filter((p) => !avoid.includes(p));
  const pool = fresh.length > 0 ? fresh : phrases.filter((p) => p !== avoid[0]);
  return pool[Math.floor(random() * pool.length)];
}

/** True when the last rotation predates the latest slot and we are still inside the catch-up window. */
export function isRotationDue(now: Date, lastRotatedAt: Date, time: string, timezone: string, windowMs = CATCH_UP_MS): boolean {
  return isDailySlotDue(now, lastRotatedAt, time, timezone, windowMs);
}

// ============================================================
// State file
// ============================================================

export interface PasswordState {
  ssid: string;
  password: string;
  rotated_at: string;
  /** newest first, at most RECENT_WINDOW */
  history: string[];
}

function statePath(): string {
  if (process.env.DAILY_PASSWORD_PATH) return process.env.DAILY_PASSWORD_PATH;
  return existsSync("/data") ? "/data/daily-password.json" : "./daily-password.json";
}

export function loadState(): PasswordState | null {
  try {
    return JSON.parse(readFileSync(statePath(), "utf-8")) as PasswordState;
  } catch {
    return null;
  }
}

export function saveState(s: PasswordState): void {
  writeFileSync(statePath(), JSON.stringify(s, null, 2));
}

// ============================================================
// Rotator
// ============================================================

export interface DailyPasswordConfig {
  ssid: string;
  /** "05:00", site-local */
  time: string;
  timezone: string;
}

export interface DailyPasswordDeps {
  getWlan(name: string): Promise<Wlan>;
  setPassphrase(id: string, passphrase: string): Promise<void>;
  load(): PasswordState | null;
  save(s: PasswordState): void;
  now?: () => Date;
  random?: () => number;
  log?: (msg: string) => void;
}

export interface PasswordView {
  ssid: string;
  password: string;
  rotated_at: string | null;
  next_rotation: string;
  /** "Mon 05:00", site-local */
  next_rotation_display: string;
  /** true = read from the controller just now; false = last known value from the state file */
  verified: boolean;
  /** why the controller could not be read right now */
  error?: string;
  /** why the last rotation attempt failed (cleared by the next good one) */
  last_error?: string;
}

const msg = (err: unknown) => (err instanceof Error ? err.message : String(err));

export class DailyPassword {
  private state: PasswordState | null;
  private live: { wlan: Wlan; at: number } | null = null;
  private inflight: Promise<PasswordState> | null = null;
  private timer: Timer | null = null;
  lastError: string | null = null;

  private readonly now: () => Date;
  private readonly random: () => number;
  private readonly log: (m: string) => void;

  constructor(
    private readonly cfg: DailyPasswordConfig,
    private readonly deps: DailyPasswordDeps,
  ) {
    this.now = deps.now ?? (() => new Date());
    this.random = deps.random ?? Math.random;
    this.log = deps.log ?? console.log;
    const s = deps.load();
    this.state = s && s.ssid === cfg.ssid ? s : null;
  }

  start(intervalMs = 60_000): void {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.log(`[daily-password] ${this.cfg.ssid}: new password every night at ${this.cfg.time} (${this.cfg.timezone})`);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One scheduler step. Never throws. */
  async tick(): Promise<void> {
    try {
      if (!this.state) return await this.adopt();
      if (isRotationDue(this.now(), new Date(this.state.rotated_at), this.cfg.time, this.cfg.timezone)) {
        await this.rotate("nightly");
      }
    } catch (err) {
      this.log(`[daily-password] ${this.cfg.ssid}: ${msg(err)} (retrying in a minute)`);
    }
  }

  /** First run: whatever the controller has becomes today's password. Nothing is changed. */
  private async adopt(): Promise<void> {
    const wlan = await this.deps.getWlan(this.cfg.ssid);
    const now = this.now();
    this.state = { ssid: this.cfg.ssid, password: wlan.passphrase, rotated_at: now.toISOString(), history: [wlan.passphrase] };
    this.deps.save(this.state);
    this.live = { wlan, at: now.getTime() };
    this.log(`[daily-password] ${this.cfg.ssid}: tracking the current password, first change ${this.display(nextSlot(now, this.cfg.time, this.cfg.timezone))}`);
  }

  /** Set a new password now. Concurrent calls share one rotation. */
  rotate(reason: string): Promise<PasswordState> {
    if (!this.inflight) {
      this.inflight = this.doRotate(reason)
        .catch((err) => {
          this.lastError = msg(err);
          throw err;
        })
        .finally(() => {
          this.inflight = null;
        });
    }
    return this.inflight;
  }

  private async doRotate(reason: string): Promise<PasswordState> {
    const wlan = await this.deps.getWlan(this.cfg.ssid);
    const history = this.state?.history ?? [];
    const next = pickNext(PHRASES, [wlan.passphrase, ...history].slice(0, RECENT_WINDOW), this.random);

    await this.deps.setPassphrase(wlan.id, next);
    const check = await this.deps.getWlan(this.cfg.ssid);
    if (check.passphrase !== next) throw new Error("the controller did not keep the new password");

    const now = this.now();
    this.state = {
      ssid: this.cfg.ssid,
      password: next,
      rotated_at: now.toISOString(),
      history: [next, ...history.filter((h) => h !== next)].slice(0, RECENT_WINDOW),
    };
    this.deps.save(this.state);
    this.live = { wlan: check, at: now.getTime() };
    this.lastError = null;
    this.log(`[daily-password] ${this.cfg.ssid}: new password set (${reason}), next change ${this.display(nextSlot(now, this.cfg.time, this.cfg.timezone))}`);
    return this.state;
  }

  /** What the dashboard shows. Reads the live password from the controller, cached for maxAgeMs. */
  async view(maxAgeMs = 60_000): Promise<PasswordView> {
    const now = this.now();
    let error: string | undefined;
    try {
      if (!this.live || now.getTime() - this.live.at > maxAgeMs) {
        this.live = { wlan: await this.deps.getWlan(this.cfg.ssid), at: now.getTime() };
      }
    } catch (err) {
      error = msg(err);
    }
    const verified = !error && !!this.live;
    const next = nextSlot(now, this.cfg.time, this.cfg.timezone);
    return {
      ssid: this.cfg.ssid,
      password: verified ? this.live!.wlan.passphrase : (this.state?.password ?? ""),
      rotated_at: this.state?.rotated_at ?? null,
      next_rotation: next.toISOString(),
      next_rotation_display: this.display(next),
      verified,
      ...(error ? { error } : {}),
      ...(this.lastError ? { last_error: this.lastError } : {}),
    };
  }

  /** Cheap, no controller call: for /status, which HA polls. */
  health(): { ssid: string; rotated_at: string | null; last_error: string | null } {
    return { ssid: this.cfg.ssid, rotated_at: this.state?.rotated_at ?? null, last_error: this.lastError };
  }

  private display(d: Date): string {
    return format(new TZDate(d, this.cfg.timezone), "EEE HH:mm");
  }
}
