/**
 * `wifi_code_network_notice`: an optional, markdown-ish note printed under the code on every
 * WiFi voucher receipt. Read live at print time, so changing the option needs no redeploy
 * and no restart.
 *
 * One style per line (the printer has no italic, and mixing styles mid-line is not supported):
 *
 *   # TEXT        large (double width + height, bold), 24 chars per line, balanced wrap
 *   ## TEXT       tall (double height, bold), 48 chars per line
 *   **TEXT**      bold
 *   _TEXT_        underlined (the printer has no italic)
 *   > TEXT        small (font B), 64 chars per line
 *   --- or --     divider line
 *   (blank line)  blank line
 *   TEXT          normal, 48 chars per line
 *
 * The printer prints ASCII only: curly quotes and dashes are straightened, anything else
 * non-ASCII (emoji, Thai) is dropped. A literal "\n" in a one-line value counts as a line break,
 * because the HA options form has a single-line text field.
 */

import { CMD, COLS_A, COLS_B, concat, divider, text, wrapWords } from "./escpos";

export const NOTICE_OPTION = "wifi_code_network_notice";
export const NOTICE_MAX_CHARS = 1000;
const LARGE_COLS = COLS_A / 2;

const underlineOn = Uint8Array.from([0x1b, 0x2d, 0x01]);
const underlineOff = Uint8Array.from([0x1b, 0x2d, 0x00]);

/** Straighten smart punctuation and drop what the printer can't print. */
export function toPrintable(s: string): string {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/ /g, " ")
    .replace(/[^\x20-\x7e]/g, "")
    .trim();
}

/** Wrap into as few lines as greedy wrapping needs, but as even as possible ("DISCONNECT VPN" / "BEFORE CONNECTING"). */
export function balanceWords(s: string, cols: number): string[] {
  const greedy = wrapWords(s, cols);
  if (greedy.length <= 1) return greedy;
  let lo = Math.max(...s.split(/\s+/).map((w) => w.length));
  let hi = cols;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (wrapWords(s, mid).length <= greedy.length) hi = mid;
    else lo = mid + 1;
  }
  return wrapWords(s, Math.min(lo, cols));
}

/** Inline markers are not rendered as styles, so strip them rather than print asterisks. */
const stripInline = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/(^|\s)_(.+?)_(?=\s|$)/g, "$1$2");

const lines = (arr: string[]) => text(arr.join("\n") + "\n");

/** Render the notice as ESC/POS parts. Empty/blank notice = nothing. Ends back in font A, normal size. */
export function renderNotice(source: string | undefined | null): Uint8Array[] {
  const src = (source ?? "").replace(/\\n/g, "\n").slice(0, NOTICE_MAX_CHARS);
  if (!src.trim()) return [];

  const parts: Uint8Array[] = [];
  let lastBlank = true; // drop leading blank lines and runs of blanks
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      if (!lastBlank) parts.push(text("\n"));
      lastBlank = true;
      continue;
    }
    lastBlank = false;

    if (/^-{2,}$/.test(line)) {
      parts.push(divider());
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^#\s+(.*)$/))) {
      const t = toPrintable(stripInline(m[1]));
      if (t) parts.push(CMD.fontA, CMD.boldOn, CMD.doubleWH, lines(balanceWords(t, LARGE_COLS)), CMD.normalSize, CMD.boldOff);
    } else if ((m = line.match(/^#{2,}\s+(.*)$/))) {
      const t = toPrintable(stripInline(m[1]));
      if (t) parts.push(CMD.fontA, CMD.boldOn, CMD.doubleH, lines(wrapWords(t, COLS_A)), CMD.normalSize, CMD.boldOff);
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      const t = toPrintable(stripInline(m[1]));
      if (t) parts.push(CMD.fontB, lines(wrapWords(t, COLS_B)), CMD.fontA);
    } else if ((m = line.match(/^\*\*(.+)\*\*$/))) {
      const t = toPrintable(stripInline(m[1]));
      if (t) parts.push(CMD.fontA, CMD.boldOn, lines(wrapWords(t, COLS_A)), CMD.boldOff);
    } else if ((m = line.match(/^_(.+)_$/))) {
      const t = toPrintable(stripInline(m[1]));
      if (t) parts.push(CMD.fontA, underlineOn, lines(wrapWords(t, COLS_A)), underlineOff);
    } else {
      const t = toPrintable(stripInline(line));
      if (t) parts.push(CMD.fontA, lines(wrapWords(t, COLS_A)));
    }
  }
  if (!parts.length) return [];
  return [...parts, CMD.fontA, CMD.normalSize, CMD.boldOff, underlineOff, text("\n")];
}

/** All the bytes, for tests and previews. */
export const noticeBytes = (source: string) => concat(...renderNotice(source));

/**
 * The current value of an add-on option, read at call time. The Supervisor API is the live
 * source (options saved in HA apply at once); /data/options.json is only written at start,
 * so it is the fallback, then the environment.
 */
export async function liveOption(key: string, envKey: string): Promise<string> {
  const token = process.env.SUPERVISOR_TOKEN;
  if (token) {
    try {
      const r = await fetch("http://supervisor/addons/self/info", {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(2000),
      });
      if (r.ok) {
        const body = (await r.json()) as { data?: { options?: Record<string, unknown> } };
        const v = body.data?.options?.[key];
        if (typeof v === "string") return v;
        if (body.data?.options) return "";
      }
    } catch {}
  }
  try {
    const opts = JSON.parse(await Bun.file("/data/options.json").text()) as Record<string, unknown>;
    if (typeof opts[key] === "string") return opts[key] as string;
  } catch {}
  return process.env[envKey] ?? "";
}
