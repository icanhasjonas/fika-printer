import { describe, expect, test } from "bun:test";
import { buildPasswordReceipt, buildReceipt, wifiQrPayload } from "../lib/receipt";
import { wrapWords } from "../lib/escpos";

const decode = (b: Uint8Array) => new TextDecoder().decode(b);

describe("wifiQrPayload", () => {
  test("password network: WPA payload, emoji SSID passes through, spaces kept", () => {
    expect(wifiQrPayload("🍪", "hack the planet")).toBe("WIFI:T:WPA;S:🍪;P:hack the planet;;");
  });
  test("open portal network: nopass", () => {
    expect(wifiQrPayload("Fika")).toBe("WIFI:T:nopass;S:Fika;;");
  });
  test("reserved characters are escaped", () => {
    expect(wifiQrPayload('a;b,c:d"e\\f', "x;y")).toBe('WIFI:T:WPA;S:a\\;b\\,c\\:d\\"e\\\\f;P:x\\;y;;');
  });
});

describe("wrapWords", () => {
  test("wraps on word boundaries within the column limit", () => {
    expect(wrapWords("DISCONNECT ANY VPN BEFORE CONNECTING THE FIRST TIME", 44)).toEqual([
      "DISCONNECT ANY VPN BEFORE CONNECTING THE",
      "FIRST TIME",
    ]);
  });
});

describe("voucher receipt", () => {
  const base = { ssid: "Fika", code: "12345-67890", durationMinutes: 120, devices: 1, validUntil: "19:00" };

  test("the network notice prints directly under the code, before the duration", async () => {
    const out = decode(await buildReceipt({ ...base, notice: "--\n# DISCONNECT VPN BEFORE CONNECTING\nFine after the code." }));
    const code = out.indexOf("12345-67890");
    const head = out.indexOf("DISCONNECT VPN");
    const body = out.indexOf("Fine after the code.");
    const duration = out.indexOf("2 hours - 1 device");
    expect(code).toBeGreaterThan(out.indexOf("Scan to connect"));
    expect(code).toBeLessThan(head);
    expect(head).toBeLessThan(body);
    expect(body).toBeLessThan(duration);
    expect(out).toContain("WIFI:T:nopass;S:Fika;;");
  });

  test("no notice set = no notice text between the code and the duration", async () => {
    for (const notice of [undefined, "", "   \n  "]) {
      const out = decode(await buildReceipt({ ...base, notice }));
      const between = out.slice(out.indexOf("12345-67890") + 11, out.indexOf("2 hours - 1 device"));
      expect(between).not.toMatch(/[A-Za-z]{2,}/);
    }
  });
});

describe("password card", () => {
  const card = { ssid: "🍪", password: "never gonna give you up", validUntil: "Mon 05:00", changesAt: "05:00" };

  test("QR joins the WPA network, password printed on one line, no VPN warning", async () => {
    const out = decode(await buildPasswordReceipt(card));
    expect(out).toContain("WIFI:T:WPA;S:🍪;P:never gonna give you up;;");
    expect(out).toContain("never gonna give you up\n");
    expect(out).toContain("Works until Mon 05:00. New password every day at 05:00.");
    expect(out).toContain("(the cookie emoji)"); // the cookie bitmap is in assets/
    expect(out).not.toContain("VPN"); // the network notice is for voucher receipts only
  });

  test("a long password drops to double height so it still fits one line", async () => {
    const long = await buildPasswordReceipt({ ...card, password: "nobody expects the spanish inquisition" });
    const short = await buildPasswordReceipt(card);
    const GS_DOUBLE_WH = "\x1d!\x11", GS_DOUBLE_H = "\x1d!\x01";
    const at = (b: Uint8Array, pw: string) => decode(b).slice(0, decode(b).indexOf(pw + "\n"));
    expect(at(long, "nobody expects the spanish inquisition").endsWith(GS_DOUBLE_H)).toBe(true);
    expect(at(short, card.password).endsWith(GS_DOUBLE_WH)).toBe(true);
  });
});
