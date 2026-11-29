/**
 * Printer EEPROM configuration commands
 *
 * Non-dangerous settings only. No factory reset, no baud rate.
 */

import type { PrinterConfig } from "./printer";

function cat(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) { result.set(a, offset); offset += a.length; }
  return result;
}

// Xprinter vendor protocol (1F 1B 1F prefix)
const VENDOR_PREFIX = [0x1f, 0x1b, 0x1f];

const COMMANDS: Record<string, { label: string; data: Uint8Array }> = {
  // Buzzer - vendor protocol
  cutter_alarm_off: {
    label: "Cutter alarm OFF",
    data: Uint8Array.from([...VENDOR_PREFIX, 0xe0, 0x13, 0x14, 0x00, 0x04, 0x02, 0x03]),
  },
  cutter_alarm_on: {
    label: "Cutter alarm ON",
    data: Uint8Array.from([...VENDOR_PREFIX, 0xe0, 0x13, 0x14, 0x01, 0x04, 0x02, 0x03]),
  },
  beep_print_off: {
    label: "Print beep OFF",
    data: Uint8Array.from([...VENDOR_PREFIX, 0xe0, 0x13, 0x14, 0x00, 0x05, 0x05, 0x01]),
  },
  // "Cutter idle mode": beeps until the receipt is torn off. Bytes from the Storyous Xprinter guide
  // (help.storyous.com "Setting the printer beep sound", read 2026-11-29). Until 0.6.0 this sent four
  // guessed E0 commands instead, which is likely why the beep kept coming back.
  idle_alarm_off: {
    label: "Idle alarm OFF (beep until torn off)",
    data: Uint8Array.from([...VENDOR_PREFIX, 0xa0, 0x00, 0x00, 0x05, 0x00, 0x05]),
  },
  // "Cutter peel mode": holds the next print until the receipt is torn off. Same source.
  peel_off: {
    label: "Peel mode OFF",
    data: Uint8Array.from([...VENDOR_PREFIX, 0xbc, 0x13, 0x14, 0x00]),
  },

  // Print width
  width_72: {
    label: "Print width 72mm",
    data: Uint8Array.from([...VENDOR_PREFIX, 0xe1, 0x13, 0x14, 0x00]),
  },
  width_80: {
    label: "Print width 80mm",
    data: Uint8Array.from([...VENDOR_PREFIX, 0xe1, 0x13, 0x14, 0x02]),
  },

  // Print density (1-8)
  density_1: { label: "Density 1 (lightest)", data: Uint8Array.from([...VENDOR_PREFIX, 0x13, 0x14, 0x01]) },
  density_2: { label: "Density 2", data: Uint8Array.from([...VENDOR_PREFIX, 0x13, 0x14, 0x02]) },
  density_3: { label: "Density 3", data: Uint8Array.from([...VENDOR_PREFIX, 0x13, 0x14, 0x03]) },
  density_4: { label: "Density 4", data: Uint8Array.from([...VENDOR_PREFIX, 0x13, 0x14, 0x04]) },
  density_5: { label: "Density 5 (default)", data: Uint8Array.from([...VENDOR_PREFIX, 0x13, 0x14, 0x05]) },
  density_6: { label: "Density 6", data: Uint8Array.from([...VENDOR_PREFIX, 0x13, 0x14, 0x06]) },
  density_7: { label: "Density 7", data: Uint8Array.from([...VENDOR_PREFIX, 0x13, 0x14, 0x07]) },
  density_8: { label: "Density 8 (darkest)", data: Uint8Array.from([...VENDOR_PREFIX, 0x13, 0x14, 0x08]) },
};

// Epson GS(E) protocol for buzzer
const GS = 0x1d;
function writeSettingCmd(a: number, value: number): Uint8Array {
  return Uint8Array.from([GS, 0x28, 0x45, 0x04, 0x00, 0x05, a, value & 0xff, (value >> 8) & 0xff]);
}

// Storyous "Version 4: completely silent" (peel off, cutter alarm off, idle off) + print beep off.
//
// SEND THESE ONE AT A TIME. The printer beeps and saves after each setting, and drops what arrives
// while it is saving. Sent as one burst (0.6.0-0.6.1), only the first two stuck and the take-paper
// alarm (A0, third) never did; sent alone, it sticks at once (2026-11-29, PRINTER-SETTINGS.md T3).
// The setting that matters most goes first. lib/beep-guard.ts re-sends the set on reconnect + 05:00.
export const NO_BEEP_SEQUENCE = ["idle_alarm_off", "cutter_alarm_off", "peel_off", "beep_print_off"] as const;
export const SETTING_GAP_MS = 2000;

COMMANDS.buzzer_off = {
  label: "All beeps OFF (vendor, one setting at a time)",
  data: cat(...NO_BEEP_SEQUENCE.map((c) => COMMANDS[c].data)), // bytes for display only; sent as a sequence
};

export const NO_BEEP_COMMAND = "buzzer_off";
export const commandBytes = (cmd: string): Uint8Array | undefined => COMMANDS[cmd]?.data;

/** Commands that are a sequence of settings: each goes out on its own connection, SETTING_GAP_MS apart. */
const SEQUENCES: Record<string, readonly string[]> = { buzzer_off: NO_BEEP_SEQUENCE };

type SendFn = (host: string, port: number, data: Uint8Array) => Promise<void>;

/** Send settings one per connection with a pause between, stopping at the first failure. */
export async function sendPrinterSequence(
  config: PrinterConfig,
  cmds: readonly string[],
  opts: { gapMs?: number; send?: SendFn; sleep?: (ms: number) => Promise<unknown> } = {},
): Promise<{ ok: boolean; bytes: number; label: string; error?: string }> {
  const { gapMs = SETTING_GAP_MS, send = sendTCP, sleep = Bun.sleep } = opts;
  let bytes = 0;
  for (const [i, cmd] of cmds.entries()) {
    const command = COMMANDS[cmd];
    if (!command) return { ok: false, bytes, label: cmd, error: `Unknown command: ${cmd}` };
    if (i > 0) await sleep(gapMs);
    try {
      await send(config.host, config.tcpPort, command.data);
      bytes += command.data.length;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[diag] Failed ${cmd}: ${msg}`);
      return { ok: false, bytes, label: cmd, error: msg };
    }
  }
  console.log(`[diag] Sent ${cmds.join(", ")} one at a time (${bytes} bytes)`);
  return { ok: true, bytes, label: cmds.join(" + ") };
}

COMMANDS.buzzer_on = {
  label: "Beeps ON (cutter alarm)",
  data: COMMANDS.cutter_alarm_on.data,
};

COMMANDS.epson_buzzer_off = {
  label: "All beeps OFF (Epson GS(E))",
  data: cat(
    Uint8Array.from([GS, 0x28, 0x45, 0x03, 0x00, 0x01, 0x49, 0x4e]), // enter settings
    writeSettingCmd(119, 0), // master buzzer off
    writeSettingCmd(120, 0), // error buzz off
    writeSettingCmd(122, 0), // autocut buzz off
    writeSettingCmd(124, 0), // pulse1 buzz off
    writeSettingCmd(126, 0), // pulse2 buzz off
    Uint8Array.from([GS, 0x28, 0x45, 0x04, 0x00, 0x02, 0x4f, 0x55, 0x54]), // exit + reset
  ),
};

export async function sendPrinterCommand(config: PrinterConfig, cmd: string): Promise<{ ok: boolean; bytes: number; label: string; error?: string }> {
  const command = COMMANDS[cmd];
  if (!command) return { ok: false, bytes: 0, label: cmd, error: `Unknown command: ${cmd}` };
  if (SEQUENCES[cmd]) return sendPrinterSequence(config, SEQUENCES[cmd]);

  try {
    await sendTCP(config.host, config.tcpPort, command.data);
    console.log(`[diag] Sent ${cmd}: ${command.label} (${command.data.length} bytes)`);
    return { ok: true, bytes: command.data.length, label: command.label };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[diag] Failed ${cmd}: ${msg}`);
    return { ok: false, bytes: 0, label: command.label, error: msg };
  }
}

function sendTCP(host: string, port: number, data: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`TCP timeout ${host}:${port}`)), 5000);
    Bun.connect({
      hostname: host, port,
      socket: {
        open(socket) {
          socket.write(data);
          socket.flush();
          setTimeout(() => { clearTimeout(timeout); socket.end(); resolve(); }, 1000);
        },
        data() {},
        error(_, err) { clearTimeout(timeout); reject(err); },
        close() { clearTimeout(timeout); resolve(); },
      },
    }).catch((err) => { clearTimeout(timeout); reject(err); }); // connect failures reject here, not via socket.error
  });
}
