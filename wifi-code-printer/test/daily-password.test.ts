import { describe, expect, test } from "bun:test";
import {
  CATCH_UP_MS,
  DailyPassword,
  isRotationDue,
  lastSlot,
  nextSlot,
  PHRASES,
  pickNext,
  RECENT_WINDOW,
  type PasswordState,
} from "../lib/daily-password";
import type { Wlan } from "../lib/unifi";

const TZ = "Asia/Bangkok"; // UTC+7, no DST
const T = "05:00"; // 05:00 Bangkok = 22:00Z the day before
const at = (iso: string) => new Date(iso);

describe("PHRASES", () => {
  test("every phrase is a valid, easy-to-type WPA2 passphrase", () => {
    for (const p of PHRASES) {
      expect(p).toMatch(/^[a-z]+( [a-z]+)*$/); // lowercase letters, single spaces, nothing to mistype
      expect(p.length).toBeGreaterThanOrEqual(8); // WPA2 minimum
      expect(p.length).toBeLessThanOrEqual(40); // fits one double-height receipt line (48 cols)
    }
  });

  test("no duplicates, and enough of them that a month never repeats", () => {
    expect(new Set(PHRASES).size).toBe(PHRASES.length);
    expect(PHRASES.length).toBeGreaterThan(RECENT_WINDOW);
  });
});

describe("pickNext", () => {
  test("never picks the current password or a recent one", () => {
    const avoid = PHRASES.slice(0, RECENT_WINDOW);
    for (let i = 0; i < 200; i++) {
      expect(avoid).not.toContain(pickNext(PHRASES, avoid, Math.random));
    }
  });

  test("when everything is recent it still avoids the current one", () => {
    const list = ["alpha beta", "gamma delta"];
    expect(pickNext(list, ["alpha beta", "gamma delta"], () => 0)).toBe("gamma delta");
  });
});

describe("schedule", () => {
  test("the slot is 05:00 Bangkok, i.e. 22:00Z the evening before", () => {
    expect(lastSlot(at("2026-11-30T23:00:00Z"), T, TZ).toISOString()).toBe("2026-11-30T22:00:00.000Z");
    expect(lastSlot(at("2026-11-30T21:59:00Z"), T, TZ).toISOString()).toBe("2026-11-29T22:00:00.000Z");
    expect(nextSlot(at("2026-11-30T21:59:00Z"), T, TZ).toISOString()).toBe("2026-11-30T22:00:00.000Z");
  });

  test("due right after the slot when the last rotation was the day before", () => {
    const last = at("2026-11-29T22:00:30Z");
    expect(isRotationDue(at("2026-11-30T21:59:00Z"), last, T, TZ)).toBe(false); // 04:59
    expect(isRotationDue(at("2026-11-30T22:00:00Z"), last, T, TZ)).toBe(true); // 05:00
    expect(isRotationDue(at("2026-11-30T22:00:10Z"), at("2026-11-30T22:00:05Z"), T, TZ)).toBe(false); // already done
  });

  test("a missed rotation catches up until 07:00, never later (guests arrive 07:30)", () => {
    const last = at("2026-11-29T22:00:00Z");
    expect(isRotationDue(at("2026-11-30T23:59:00Z"), last, T, TZ)).toBe(true); // 06:59
    expect(isRotationDue(at("2026-12-01T00:00:00Z"), last, T, TZ)).toBe(false); // 07:00
    expect(CATCH_UP_MS).toBe(2 * 3_600_000);
  });
});

/** In-memory controller + state file. */
function rig(opts: { passphrase?: string; state?: PasswordState | null; failSet?: boolean; dropSet?: boolean } = {}) {
  const ctl = { passphrase: opts.passphrase ?? "hello world", puts: 0, down: false };
  let saved: PasswordState | null = opts.state ?? null;
  let clock = at("2026-11-29T08:00:00Z"); // Sunday 15:00 Bangkok
  const logs: string[] = [];
  const dp = new DailyPassword(
    { ssid: "🍪", time: T, timezone: TZ },
    {
      getWlan: async (name): Promise<Wlan> => {
        if (ctl.down) throw new Error("ECONNREFUSED");
        return { id: "wlan1", name, passphrase: ctl.passphrase };
      },
      setPassphrase: async (_id, p) => {
        ctl.puts++;
        if (opts.failSet) throw new Error("UniFi API 401");
        if (!opts.dropSet) ctl.passphrase = p;
      },
      load: () => saved,
      save: (s) => {
        saved = s;
      },
      now: () => clock,
      random: () => 0.5,
      log: (m) => logs.push(m),
    },
  );
  return { dp, ctl, logs, saved: () => saved, setClock: (iso: string) => (clock = at(iso)) };
}

describe("DailyPassword", () => {
  test("first run adopts the live password and changes nothing", async () => {
    const r = rig();
    await r.dp.tick();
    expect(r.ctl.puts).toBe(0);
    expect(r.saved()?.password).toBe("hello world");
    expect(r.saved()?.history).toEqual(["hello world"]);
  });

  test("rotates once at 05:00, reads it back, saves it, and does not rotate again that day", async () => {
    const r = rig();
    await r.dp.tick(); // adopt on Sunday afternoon
    r.setClock("2026-11-29T22:00:20Z"); // Monday 05:00:20
    await r.dp.tick();
    await r.dp.tick();
    expect(r.ctl.puts).toBe(1);
    expect(r.ctl.passphrase).not.toBe("hello world");
    expect(PHRASES).toContain(r.ctl.passphrase);
    expect(r.saved()?.password).toBe(r.ctl.passphrase);
    expect(r.saved()?.history.slice(0, 2)).toEqual([r.ctl.passphrase, "hello world"]);
    expect((await r.dp.view()).password).toBe(r.ctl.passphrase);
  });

  test("a failed PUT keeps the old password, reports it, and retries on the next tick", async () => {
    const state = { ssid: "🍪", password: "hello world", rotated_at: "2026-11-28T22:00:00Z", history: ["hello world"] };
    const r = rig({ state, failSet: true });
    r.setClock("2026-11-29T22:01:00Z");
    await r.dp.tick();
    await r.dp.tick();
    expect(r.ctl.puts).toBe(2);
    expect(r.saved()?.password).toBe("hello world");
    const v = await r.dp.view();
    expect(v.password).toBe("hello world");
    expect(v.last_error).toContain("401");
    expect(r.dp.health().last_error).toContain("401");
  });

  test("if the controller silently keeps the old password, the rotation counts as failed", async () => {
    const state = { ssid: "🍪", password: "hello world", rotated_at: "2026-11-28T22:00:00Z", history: [] };
    const r = rig({ state, dropSet: true });
    await expect(r.dp.rotate("manual")).rejects.toThrow("did not keep");
    expect(r.saved()?.password).toBe("hello world");
  });

  test("controller unreachable: the screen shows the last known password, flagged unverified", async () => {
    const state = { ssid: "🍪", password: "hack the planet", rotated_at: "2026-11-28T22:00:00Z", history: [] };
    const r = rig({ state });
    r.ctl.down = true;
    const v = await r.dp.view();
    expect(v).toMatchObject({ password: "hack the planet", verified: false, error: "ECONNREFUSED", next_rotation_display: "Mon 05:00" });
  });

  test("two rotate calls at once make one change", async () => {
    const r = rig({ state: { ssid: "🍪", password: "hello world", rotated_at: "2026-11-28T22:00:00Z", history: [] } });
    const [a, b] = await Promise.all([r.dp.rotate("manual"), r.dp.rotate("manual")]);
    expect(a).toBe(b);
    expect(r.ctl.puts).toBe(1);
  });

  test("a state file for another SSID is ignored (re-adopted)", async () => {
    const r = rig({ state: { ssid: "Fika", password: "x", rotated_at: "2026-11-28T22:00:00Z", history: [] } });
    await r.dp.tick();
    expect(r.saved()?.ssid).toBe("🍪");
    expect(r.ctl.puts).toBe(0);
  });
});
