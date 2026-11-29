import { describe, expect, test } from "bun:test";
import { BeepGuard, MIN_GAP_MS } from "../lib/beep-guard";
import { commandBytes, NO_BEEP_COMMAND } from "../lib/printer-commands";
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

describe("no-beep command bytes", () => {
  test("is the documented silent set: peel off, cutter alarm off, idle off, print beep off", () => {
    expect(hex(commandBytes(NO_BEEP_COMMAND))).toBe(
      [
        "1f 1b 1f bc 13 14 00", // cutter peel mode: no
        "1f 1b 1f e0 13 14 00 04 02 03", // cutter with alarm: no
        "1f 1b 1f a0 00 00 05 00 05", // cutter idle mode: no
        "1f 1b 1f e0 13 14 00 05 05 01", // beep on print: off
      ].join(" "),
    );
  });

  test("never contains the factory reset command (1F 1B 1F 11 11 00)", () => {
    expect(hex(commandBytes(NO_BEEP_COMMAND))).not.toContain("1f 1b 1f 11 11 00");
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
