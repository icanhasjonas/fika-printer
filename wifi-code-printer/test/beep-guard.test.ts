import { describe, expect, test } from "bun:test";
import { BeepGuard, MIN_GAP_MS } from "../lib/beep-guard";
import { commandBytes, NO_BEEP_COMMAND, NO_BEEP_SEQUENCE, SETTING_GAP_MS, sendPrinterSequence } from "../lib/printer-commands";
import { startPrinterKeepalive } from "../lib/keepalive";

const hex = (b?: Uint8Array) => Buffer.from(b ?? []).toString("hex").match(/.{2}/g)!.join(" ");

function rig(ok = true) {
  let clock = new Date("2026-11-29T08:00:00Z"); // 15:00 Bangkok
  const sent: Date[] = [];
  const g = new BeepGuard({
    send: async () => {
      sent.push(clock);
      return ok ? { ok: true } : { ok: false, error: "ECONNREFUSED" };
    },
    timezone: "Asia/Bangkok",
    now: () => clock,
    log: () => {},
  });
  return { g, sent, at: (iso: string) => (clock = new Date(iso)) };
}

describe("no-beep settings", () => {
  test("the documented silent set, take-paper alarm (A0) first", () => {
    expect(NO_BEEP_SEQUENCE.map((c) => hex(commandBytes(c)))).toEqual([
      "1f 1b 1f a0 00 00 05 00 05", // cutter idle alarm (beep until paper taken): no
      "1f 1b 1f e0 13 14 00 04 02 03", // cutter with alarm: no
      "1f 1b 1f bc 13 14 00", // cutter peel mode: no
      "1f 1b 1f e0 13 14 00 05 05 01", // beep on print: off
    ]);
  });

  test("never contains the factory reset command (1F 1B 1F 11 11 00)", () => {
    expect(hex(commandBytes(NO_BEEP_COMMAND))).not.toContain("1f 1b 1f 11 11 00");
  });

  // Regression 2026-11-29: one burst made the printer drop A0 while saving the earlier settings.
  test("goes out one setting per write, with a pause between, never as one burst", async () => {
    const writes: string[] = [];
    const sleeps: number[] = [];
    const r = await sendPrinterSequence({ host: "p", tcpPort: 9100 } as any, NO_BEEP_SEQUENCE, {
      send: async (_h, _p, data) => void writes.push(hex(data)),
      sleep: async (ms) => void sleeps.push(ms),
    });
    expect(r.ok).toBe(true);
    expect(writes).toEqual(NO_BEEP_SEQUENCE.map((c) => hex(commandBytes(c))));
    expect(sleeps).toEqual([SETTING_GAP_MS, SETTING_GAP_MS, SETTING_GAP_MS]);
    expect(SETTING_GAP_MS).toBeGreaterThanOrEqual(1000);
  });

  test("stops at the first failed write and reports it", async () => {
    let n = 0;
    const r = await sendPrinterSequence({ host: "p", tcpPort: 9100 } as any, NO_BEEP_SEQUENCE, {
      send: async () => { if (++n === 2) throw new Error("ECONNREFUSED"); },
      sleep: async () => {},
    });
    expect(r).toMatchObject({ ok: false, label: "cutter_alarm_off", error: "ECONNREFUSED" });
    expect(n).toBe(2);
  });
});

describe("BeepGuard", () => {
  test("sends when the printer comes online, but at most once per 30 min", async () => {
    const r = rig();
    await r.g.onPrinterOnline();
    r.at("2026-11-29T08:10:00Z");
    await r.g.onPrinterOnline(); // flap 10 min later: skipped
    r.at(new Date(Date.parse("2026-11-29T08:00:00Z") + MIN_GAP_MS).toISOString());
    await r.g.onPrinterOnline();
    expect(r.sent.length).toBe(2);
  });

  test("daily backstop at 05:00 Bangkok, not during opening hours", async () => {
    const r = rig();
    await r.g.onPrinterOnline(); // Sunday 15:00
    r.at("2026-11-29T21:59:00Z"); // Mon 04:59
    await r.g.tick();
    r.at("2026-11-29T22:00:30Z"); // Mon 05:00
    await r.g.tick();
    await r.g.tick();
    r.at("2026-11-30T03:00:00Z"); // Mon 10:00
    await r.g.tick();
    expect(r.sent.map((d) => d.toISOString())).toEqual(["2026-11-29T08:00:00.000Z", "2026-11-29T22:00:30.000Z"]);
  });

  test("a failed send is reported and retried on the next minute in the window", async () => {
    const r = rig(false);
    r.at("2026-11-29T22:01:00Z");
    await r.g.tick();
    r.at("2026-11-29T22:02:00Z");
    await r.g.tick();
    expect(r.sent.length).toBe(2);
    expect(r.g.health()).toEqual({ last_sent: null, last_error: "ECONNREFUSED" });
  });
});

test("keepalive calls onOnline on each transition to online, first check included", async () => {
  const states = [true, false, true, true];
  let i = 0;
  let onlines = 0;
  const ka = startPrinterKeepalive(
    async () => ({ online: states[Math.min(i++, states.length - 1)] }),
    1_000_000,
    () => {},
    () => onlines++,
  );
  await Bun.sleep(5);
  for (let n = 0; n < 3; n++) await ka.tick();
  ka.stop();
  expect(onlines).toBe(2);
});
