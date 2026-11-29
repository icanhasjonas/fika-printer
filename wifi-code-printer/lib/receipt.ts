/**
 * FIKA WiFi receipt builder
 *
 * Builds ESC/POS binary data for a WiFi voucher receipt.
 * Logo is pre-converted to raster bitmap (see build-logo.ts).
 */

import { CMD, COLS_A, concat, divider, feed, qrCode, rasterBitmap, text, wrapWords } from "./escpos";

export interface ReceiptData {
  ssid: string;
  code: string;
  durationMinutes: number;
  devices: number;
  validUntil?: string;  // "19:00" - if set, shows "Valid until 19:00" instead of duration
}

interface LogoBitmap {
  widthBytes: number;
  height: number;
  data: Uint8Array;
}

const bitmapCache = new Map<string, LogoBitmap | null>();

/**
 * Load a pre-converted raster bitmap from assets/ (see build-logo.ts)
 */
async function loadBitmap(name: "logo.bin" | "cookie.bin"): Promise<LogoBitmap | null> {
  if (bitmapCache.has(name)) return bitmapCache.get(name)!;

  let bitmap: LogoBitmap | null = null;
  try {
    const file = Bun.file(new URL(`../assets/${name}`, import.meta.url).pathname);
    if (await file.exists()) {
      const buf = new Uint8Array(await file.arrayBuffer());
      bitmap = { widthBytes: buf[0] | (buf[1] << 8), height: buf[2] | (buf[3] << 8), data: buf.slice(4) };
    }
  } catch {}
  bitmapCache.set(name, bitmap);
  return bitmap;
}

const loadLogo = () => loadBitmap("logo.bin");

/**
 * Join-WiFi QR payload. Escapes the characters the format reserves (\ ; , : ").
 * No password = open network (the portal SSID).
 */
export function wifiQrPayload(ssid: string, password?: string): string {
  const esc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
  return password ? `WIFI:T:WPA;S:${esc(ssid)};P:${esc(password)};;` : `WIFI:T:nopass;S:${esc(ssid)};;`;
}

/** A VPN hides the portal's login page, so the code can't be entered. Voucher receipts only. */
export const VPN_HEADING = "DISCONNECT ANY VPN BEFORE CONNECTING THE FIRST TIME";
export const VPN_BODY = "You're free to enable your VPN again after you've entered the WiFi code.";

function timestampNow(): string {
  return new Date().toLocaleString("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/** Logo (or text fallback) + "~ FREE WIFI ~", shared by both WiFi receipts. */
async function wifiHeader(): Promise<Uint8Array[]> {
  const logo = await loadLogo();
  const parts: Uint8Array[] = [CMD.init, CMD.alignCenter, feed(2)];
  if (logo) {
    parts.push(rasterBitmap(logo.widthBytes, logo.height, logo.data), feed(1));
  } else {
    parts.push(CMD.fontA, CMD.boldOn, CMD.invertOn);
    parts.push(text("  " + " ".repeat(14) + "F I K A" + " ".repeat(15) + "  \n"));
    parts.push(text("  " + " ".repeat(10) + "COFFEE & COWORK" + " ".repeat(11) + "  \n"));
    parts.push(CMD.invertOff, CMD.boldOff, feed(1));
  }
  parts.push(CMD.fontA, CMD.boldOn, CMD.doubleH, text("~ FREE WIFI ~\n"), CMD.normalSize, CMD.boldOff, feed(1));
  return parts;
}

function qrSection(payload: string): Uint8Array[] {
  return [divider(), CMD.fontB, text("Scan to connect\n"), CMD.fontA, feed(1), CMD.alignCenter, qrCode(payload, 8, 0x31), feed(1)];
}

/** One-liner + timestamp + cut. */
function wifiFooter(): Uint8Array[] {
  return [CMD.fontB, text(randomOneLiner() + "\n"), CMD.fontA, feed(2), CMD.fontB, text(timestampNow() + "\n"), CMD.fontA, feed(3), CMD.cutPartial];
}

/** White-on-black block, every line padded to the same width so it reads as one box. */
function vpnSection(): Uint8Array[] {
  const lines = wrapWords(VPN_HEADING, COLS_A - 4);
  const w = Math.max(...lines.map((l) => l.length)) + 2;
  const boxed = lines.map((l) => {
    const left = Math.floor((w - l.length) / 2);
    return " ".repeat(left) + l + " ".repeat(w - l.length - left);
  });
  return [
    divider(),
    feed(1),
    CMD.fontA, CMD.boldOn, CMD.invertOn,
    text(boxed.join("\n") + "\n"),
    CMD.invertOff, CMD.boldOff,
    CMD.fontB, text(wrapWords(VPN_BODY, 60).join("\n") + "\n"), CMD.fontA,
    feed(1),
  ];
}

/**
 * Format duration in human-friendly units
 * 30 -> "30 min"
 * 60 -> "1 hour"
 * 120 -> "2 hours"
 * 1440 -> "1 day"
 * 43200 -> "30 days"
 */
function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) {
    const h = Math.round(minutes / 60);
    return h === 1 ? "1 hour" : `${h} hours`;
  }
  const d = Math.round(minutes / 1440);
  return d === 1 ? "1 day" : `${d} days`;
}

const ONE_LINERS = [
  "Coffee first, WiFi second. Priorities.",
  "Decaf is just bean-flavored disappointment.",
  "This WiFi runs on caffeine and good vibes.",
  "Life begins after coffee. And WiFi.",
  "Espresso yourself. We won't judge.",
  "Behind every great person is a great cup of coffee.",
  "Today's forecast: 100% chance of coffee.",
  "Coffee: because adulting is hard.",
  "May your coffee be strong and your WiFi stronger.",
  "No talkie before coffee.",
  "Coffee is a hug in a mug.",
  "But first, coffee. Then WiFi. Then world domination.",
  "I like my coffee like I like my mornings: dark.",
  "A yawn is a silent scream for coffee.",
  "Coffee doesn't ask silly questions. Coffee understands.",
  "This code will self-destruct after your last sip.",
  "Powered by coffee beans and tropical breezes.",
  "WiFi password? That's above my pay grade. Use the code.",
  "You had me at 'free WiFi'.",
  "Coffee: the gasoline of the human engine.",
  "Procaffeinating: the tendency to not start anything until coffee.",
  "Instant human, just add coffee.",
  "Stay grounded, drink coffee, use WiFi.",
  "Warning: WiFi may cause extended cafe visits.",
  "Life is too short for bad coffee and slow WiFi.",
];

function randomOneLiner(): string {
  return ONE_LINERS[Math.floor(Math.random() * ONE_LINERS.length)];
}

/**
 * Build a complete WiFi voucher receipt
 */
export async function buildReceipt(receipt: ReceiptData): Promise<Uint8Array> {
  const parts: Uint8Array[] = await wifiHeader();

  // === VPN warning, first: a VPN hides the login page ===
  parts.push(...vpnSection());

  // === QR code section ===
  parts.push(...qrSection(wifiQrPayload(receipt.ssid)));

  // === Network name ===
  parts.push(divider());
  parts.push(feed(1));
  parts.push(CMD.fontB, text("Network\n"));
  parts.push(CMD.fontA, CMD.boldOn, CMD.doubleWH);
  parts.push(text(receipt.ssid + "\n"));
  parts.push(CMD.normalSize, CMD.boldOff);
  parts.push(feed(1));

  // === VOUCHER CODE (BIG) ===
  parts.push(CMD.fontB, text("Enter this code when prompted\n"));
  parts.push(feed(1));
  parts.push(CMD.fontA, CMD.boldOn, CMD.doubleWH);
  parts.push(text(receipt.code + "\n"));
  parts.push(CMD.normalSize, CMD.boldOff);
  parts.push(feed(1));

  // === Duration + validity ===
  parts.push(divider());
  parts.push(CMD.fontB);
  const deviceStr = receipt.devices === 1 ? "1 device" : `${receipt.devices} devices`;
  parts.push(text(`${formatDuration(receipt.durationMinutes)} - ${deviceStr}\n`));
  if (receipt.validUntil) {
    parts.push(text(`Must be activated before ${receipt.validUntil}\n`));
  }
  parts.push(CMD.fontA);
  parts.push(feed(1));

  parts.push(...wifiFooter());
  return concat(...parts);
}

export interface PasswordCardData {
  ssid: string;
  password: string;
  /** "Mon 05:00" - when this password stops working */
  validUntil: string;
  /** "05:00" - the daily change time */
  changesAt: string;
}

/**
 * Card for the password network (🍪): no portal, no code, just the password.
 * The printer can't print emoji, so the network name is the cookie bitmap.
 */
export async function buildPasswordReceipt(card: PasswordCardData): Promise<Uint8Array> {
  const parts: Uint8Array[] = await wifiHeader();
  parts.push(CMD.fontB, text("No login page. Just the password.\n"), CMD.fontA, feed(1));

  parts.push(...qrSection(wifiQrPayload(card.ssid, card.password)));

  // === Network: the cookie ===
  parts.push(divider(), feed(1));
  parts.push(CMD.fontB, text("Network\n"), CMD.fontA, feed(1));
  const cookie = await loadBitmap("cookie.bin");
  if (cookie) parts.push(rasterBitmap(cookie.widthBytes, cookie.height, cookie.data));
  parts.push(CMD.fontB, text(cookie ? "(the cookie emoji)\n" : "the cookie emoji\n"), CMD.fontA, feed(1));

  // === Password: one line, never wrapped (a wrapped line hides where the spaces are) ===
  parts.push(CMD.fontB, text("Password\n"), CMD.fontA, feed(1));
  parts.push(CMD.boldOn, card.password.length <= COLS_A / 2 ? CMD.doubleWH : CMD.doubleH);
  parts.push(text(card.password + "\n"));
  parts.push(CMD.normalSize, CMD.boldOff);
  parts.push(CMD.fontB, text("all lowercase, with the spaces\n"), CMD.fontA, feed(1));

  // === Validity ===
  parts.push(divider());
  parts.push(CMD.fontB, text(`Works until ${card.validUntil}. New password every day at ${card.changesAt}.\n`), CMD.fontA, feed(1));

  parts.push(...wifiFooter());
  return concat(...parts);
}

/**
 * Build a custom message receipt
 */
export interface MessageData {
  subject: string;
  message?: string;
  footer?: string;
  includeLogo?: boolean;
}

export async function buildMessageReceipt(msg: MessageData): Promise<Uint8Array> {
  const logo = msg.includeLogo ? await loadLogo() : null;
  const timestamp = timestampNow();

  const parts: Uint8Array[] = [
    CMD.init,
    CMD.alignCenter,
    feed(2),
  ];

  // === LOGO ===
  if (logo) {
    parts.push(rasterBitmap(logo.widthBytes, logo.height, logo.data));
    parts.push(feed(1));
  }

  // === SUBJECT (BIG) ===
  parts.push(CMD.fontA, CMD.boldOn, CMD.doubleWH);
  parts.push(text(msg.subject + "\n"));
  parts.push(CMD.normalSize, CMD.boldOff);
  parts.push(feed(1));

  // === MESSAGE ===
  if (msg.message) {
    parts.push(divider());
    parts.push(feed(1));
    parts.push(CMD.fontB);
    for (const line of msg.message.split("\n")) {
      parts.push(text(line + "\n"));
    }
    parts.push(CMD.fontA);
    parts.push(feed(1));
  }

  // === FOOTER (BIG) ===
  if (msg.footer) {
    parts.push(divider());
    parts.push(feed(1));
    parts.push(CMD.fontA, CMD.boldOn, CMD.doubleWH);
    parts.push(text(msg.footer + "\n"));
    parts.push(CMD.normalSize, CMD.boldOff);
    parts.push(feed(1));
  }

  // === Timestamp ===
  parts.push(CMD.fontB);
  parts.push(text(timestamp + "\n"));
  parts.push(CMD.fontA);
  parts.push(feed(3));
  parts.push(CMD.cutPartial);

  return concat(...parts);
}

/**
 * Build a simple test receipt (no voucher needed)
 */
export async function buildTestReceipt(): Promise<Uint8Array> {
  const logo = await loadLogo();

  const parts: Uint8Array[] = [
    CMD.init,
    CMD.alignCenter,
    feed(2),
  ];

  if (logo) {
    parts.push(rasterBitmap(logo.widthBytes, logo.height, logo.data));
    parts.push(feed(1));
  }

  parts.push(CMD.fontA, CMD.boldOn, CMD.doubleH);
  parts.push(text("PRINTER TEST\n"));
  parts.push(CMD.normalSize, CMD.boldOff);
  parts.push(feed(1));

  parts.push(divider());
  parts.push(CMD.fontB);
  parts.push(text(`Time: ${new Date().toLocaleString()}\n`));
  parts.push(text("If you can read this, printing works!\n"));
  parts.push(CMD.fontA);
  parts.push(feed(4));
  parts.push(CMD.cutPartial);

  return concat(...parts);
}
