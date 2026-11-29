import { describe, expect, test } from "bun:test";
import { balanceWords, noticeBytes, renderNotice, toPrintable } from "../lib/notice";

const decode = (b: Uint8Array) => new TextDecoder().decode(b);
const GS_SIZE_LARGE = "\x1d!\x11";
const GS_SIZE_TALL = "\x1d!\x01";
const BOLD_ON = "\x1bE\x01";
const UNDERLINE_ON = "\x1b-\x01";
const FONT_B = "\x1bM\x01";

describe("renderNotice", () => {
  test("empty or blank = nothing at all", () => {
    for (const s of [undefined, null, "", "  ", "\n\n", "\\n"]) expect(renderNotice(s as any)).toEqual([]);
  });

  test("# is large + bold, wrapped evenly to 24 columns", () => {
    const out = decode(noticeBytes("# DISCONNECT VPN BEFORE CONNECTING"));
    expect(out).toContain(BOLD_ON + GS_SIZE_LARGE + "DISCONNECT VPN\nBEFORE CONNECTING\n");
  });

  test("## is tall + bold, > is small, ** is bold, _ is underlined, -- is a divider", () => {
    const out = decode(noticeBytes("## Tall one\n> small print\n**bold line**\n_hello world italic_\n--\nplain"));
    expect(out).toContain(BOLD_ON + GS_SIZE_TALL + "Tall one\n");
    expect(out).toContain(FONT_B + "small print\n");
    expect(out).toContain(BOLD_ON + "bold line\n");
    expect(out).toContain(UNDERLINE_ON + "hello world italic\n");
    expect(out).toContain("-".repeat(64) + "\n");
    expect(out).toContain("plain\n");
    expect(out).not.toContain("**");
    expect(out).not.toContain("_hello");
  });

  test("ends back at normal size, font A, bold and underline off", () => {
    const out = decode(noticeBytes("# BIG"));
    expect(out.endsWith("\x1bM\x00\x1d!\x00\x1bE\x00\x1b-\x00\n")).toBe(true);
  });

  test("a literal \\n (single-line HA field) is a line break; blank runs collapse", () => {
    const out = decode(noticeBytes("# A\\n\\n\\n\\nB"));
    expect(out).toContain("A\n");
    expect(out).toContain("B\n");
    expect(out.indexOf("A\n")).toBeLessThan(out.indexOf("B\n"));
    expect(out.match(/\x1bE\x00\n/g)?.length).toBe(1); // exactly one blank line between A and B
    expect(out).not.toContain("\n\n\n");
  });

  test("long plain text wraps to 48 columns on word boundaries", () => {
    const out = decode(noticeBytes("Fine to turn your VPN back on after you've entered the code."));
    expect(out).toContain("Fine to turn your VPN back on after you've\nentered the code.\n");
  });
});

describe("toPrintable", () => {
  test("straightens smart punctuation, drops emoji and other non-ASCII", () => {
    expect(toPrintable("you’ve “entered” – ok… 🍪 ไทย")).toBe('you\'ve "entered" - ok...');
  });
});

describe("balanceWords", () => {
  test("same number of lines as greedy, but even", () => {
    expect(balanceWords("DISCONNECT VPN BEFORE CONNECTING", 24)).toEqual(["DISCONNECT VPN", "BEFORE CONNECTING"]);
    expect(balanceWords("SHORT", 24)).toEqual(["SHORT"]);
  });
});
