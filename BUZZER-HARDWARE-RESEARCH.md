# XP-C300H beeper: hardware options

> Research date: 2026-12-01. Research only. Nothing was sent to the printer or any network device.\
> Scope: physically silencing the master beeper on the FIKA Xprinter XP-C300H (firmware `7.037PR1C`).\
> Builds on [PRINTER-SETTINGS.md](PRINTER-SETTINGS.md) § "Kill-the-beep research". The software attempts listed there are not repeated here.

Verification labels used below:

- **verified**: the source shows or states it for the XP-C300H itself
- **sibling-model**: the source is for a related Xprinter model (C260, generic "80 series")
- **unverified**: my own inference, or a source I could not open or confirm

## TL;DR

The XP-C300H has a physical 8-way DIP switch. It sits behind a small flush black hatch on the underside, next to the rating label. That hatch does not look like a door, which would explain why T1 ("no visible DIP switches") found nothing. **SW-2 is the beeper switch: ON = beeper on, OFF = beeper off.** Switch SW-2 to OFF with the printer powered off, power it back on, then print a self-test and check that it says `Beeper: No`. No tools are needed, and it is fully reversible.

This most likely also explains why `1F 1B 1F BF 00` did nothing in T4. Xprinter's own tool manual says the software DIP setting is "only for machines without dial switches", and this machine has physical switches.

## 1. DIP switches

| # | Finding | Level | Source |
|---|---|---|---|
| F1 | The XP-C300H has a box on its underside holding the DIP switches for manual setup. To open it, press the latch on the box cover and pull in the direction of the arrow. The switches are numbered 1 to 8. | **verified** | Freedelivery (Ukrainian reseller) XP-C300H listing, archived 2022-06-10: [web.archive.org snapshot](https://web.archive.org/web/20220610051437/https://freedelivery.com.ua/elektronika-52/termoprintery/termoprinter-pos-chekovyi-printer-so-zvonkom-usb-lan-xp-c300h-58-80mm.html). The live page is gone. Original Russian text: "На нижней стороне термопринтера XP-C300H есть бокс, в котором находятся DIP переключатели ... нажать на защелку крышки бокса и ... потянуть в направлении стрелки." |
| F2 | Video of an XP-C300H being muted with this hatch. The rating label reads `Model: XP-C300H`, serial `XPC300H-BM2106...`, `Interface: RS232+USB+LAN`. The hatch is a flush black rectangle, about the size of a matchbox, just to the left of the rating label, toward the rear edge (power-cord end). A small molded tab or arrow sits on its rear edge. Pressing that tab slides the cover off and exposes a red 8-way DIP switch (brand mark "DTF") on the green mainboard. A pen flips one lever, the cover goes back on, and a self-test is printed. | **verified** | ESS Syntech, "How to Mute the Xprinter XP-C300H and NITA D300H Receipt Printer", 2024-01-27, [youtube.com/watch?v=4y47RgpjhUA](https://www.youtube.com/watch?v=4y47RgpjhUA), hatch scene at about 0:27 to 0:47. My frame grabs: `.claude/temp/dl-yt/hd_t30.png` (closed hatch) and `hd_t38.png` (open). At 1080p I cannot read with certainty which lever moves. The pen ends near SW-2. |
| F3 | The same hatch and DIP block are used to switch the XP-C300H between 80 mm and 58 mm paper, followed by a self-test. This matches your self-test legend ("SW-3 paper width 58mm"), so the firmware does read these physical switches. | **verified** | ESS Syntech, XP-C300H 80 mm to 58 mm mode, [youtube.com/watch?v=JPZc0SQnXiU](https://www.youtube.com/watch?v=JPZc0SQnXiU), about 0:36 to 0:54 |
| F4 | DIP table for the XP-C300H: SW-1 cutter (ON = no), **SW-2 "Select beeper" (ON = YES, OFF = NO)**, SW-3 print density, SW-4 two-byte chars, SW-5 chars per line (ON = 42), SW-6 retain, SW-7/8 baud. | **verified** (2022 unit) | Table image on the same archived Freedelivery listing: [image](https://web.archive.org/web/2022im_/https://freedelivery.com.ua/image/catalog/product/115433/2Tablitsa-funktsiy-DIP-pereklyuchateley.jpg) |
| F5 | Your unit's own self-test legend (2026-11-29, firmware 7.037PR1C) differs from F4 on SW-3 (paper width 58 mm) and SW-6 (cutter with cash drawer). **SW-2 is the beeper in both.** Your self-test reads `Beeper: Yes`, which fits SW-2 currently being ON. | **verified** (your printout) | [PRINTER-SETTINGS.md](PRINTER-SETTINGS.md), T2 entry |
| F6 | XPrinter C260 series: a small switch No. 2 under the printer controls the beeper. "If the switch is OFF, the printer won't beep even if it's enabled in the program." The article photo shows the same red 8-way "DTF" DIP under a hatch in the base. | **sibling-model** | Storyous help, "Setting the printer beep sound", [help.storyous.com](https://help.storyous.com/hc/en-gb/articles/32348215779729-Setting-the-printer-beep-sound-software) (fetched through FlareSolverr because Cloudflare blocks plain fetches; photo is article attachment 48226212689681) |
| F7 | Xprinter's generic 80-series manual (2016) puts the DIP block in a recess on the base and lists SW-2 "蜂鸣提示" (beep prompt) as ON = yes, OFF = no. | **sibling-model** | Xprinter official download, [80系列打印机使用说明书.rar](https://v4.cecdn.yun300.cn/100001_2103235147/80%E7%B3%BB%E5%88%97%E6%89%93%E5%8D%B0%E6%9C%BA%E4%BD%BF%E7%94%A8%E8%AF%B4%E6%98%8E%E4%B9%A6.rar), linked from [xprinter.net/companyfile/3/](https://www.xprinter.net/companyfile/3/). The CDN needs that page as the Referer. It contains `XP-80MM manual cn.pdf`, pages 4 and 5. |
| F8 | Xprinter's tool manual: "DIP switches Settings: Three modes: 58 series, 76 series and 80 series **(only for machines without dial switches)**". "Dial switch" is the Chinese term 拨码开关, meaning DIP switch. | **verified** (vendor tool manual; does not name models) | [Instructions on XPrinter V3.0C Testing tools (PDF)](https://www.iterator.com.ua/ua/images/Instructions/drivers/printer-chekov/Instruction-XPrinter-V3.0C-Testing-tool.pdf), section 9 |

**Exact procedure (from F1, F2, F4, F5).** I have not run it on your unit.

1. Switch the printer off at its power switch and pull the 24 V plug.
2. Turn the printer upside down with the rear edge (power socket) facing away from you. Find the flush rectangular cover just left of the white rating label.
3. Press the small tab on its rear edge and slide or pull the cover in the direction of the molded arrow.
4. Note the position of all 8 levers (take a photo). Move **SW-2** to the side away from "ON". The `ON` mark is printed on the switch body next to SW-1.
5. Put the cover back, power on, and print a self-test, either over the network (`1F 1B 1F 67 00`) or by holding FEED at power-on and releasing it after 3 to 5 s. Expect `Beeper: No`, with Cutter, 48/64 and 72mm unchanged.

**Button sequences.** None of the sources describe a FEED-button or self-test menu that toggles the buzzer on this family. The documented FEED-at-power-on actions are: self-test (release after 3 to 5 s, [Storyous](https://help.storyous.com/hc/en-gb/articles/32348215779729-Setting-the-printer-beep-sound-software)), hex dump (release after about 10 s, generic 80 manual p.5, sibling-model), and factory reset (about 20 s, both sources). Do not hold it for 20 s.

**Caveat (unverified).** Every XP-C300H source above is a 2021 to 2024 unit. Yours is a 2025 four-in-one (WiFi) build. I found no source that shows the hatch on the WiFi variant specifically. Your self-test printing a full SW-1 to SW-8 legend is a strong hint that the switches are still there.

## 2. The Windows / Android utility route

| # | Finding | Level | Source |
|---|---|---|---|
| F9 | Current official tool: "芯烨票据产品打印测试工具 v4.0.7 (2026-03-18)" (Xprinter receipt-printer test tool), Windows, 2.0 MB 7z, "can set every function of the printer" for 58 and 80 mm models. The older V3.0C is what Storyous links. There is also an Android "Xtest" app that sets parameters over WiFi and Bluetooth. | **verified** (vendor download page) | [xprinter.net driver/tool downloads](https://www.xprinter.net/Driver_Download/1856512085177315328-24-12.html). The direct 7z link needs that page as the Referer. |
| F10 | **What the tool's "P80 DIP Settings / Select beeper" button actually sends:** 6 bytes, `1F 1B 1F BF <dip> 00`. Bit 1 of `<dip>` is the beeper. The tool also sends `A0` alarm (9 bytes) and `E0` cut-with-beep (10 bytes, `1F 1B 1F E0 13 14 0n 04 02 03`), which match what the add-on already sends. | **verified** for the tool, by disassembling `XPrinter.exe` v4.0.7 (P80 DIP handler at VA `0x471120`; it builds `1F 1B 1F BF` + DIP byte + `00` and calls the port-write routine with length 6). Not run against a printer. | Binary from F9 |
| F11 | Your T4 sent `1F 1B 1F BF 00` (5 bytes). The vendor tool sends a 6th byte, `00`. So T4 was not byte-identical to what the tool sends. F8 is still the better explanation for "no effect", because this unit has physical switches and the software DIP is documented as applying only to machines without them. I would not spend more time on `BF`: flipping the real switch makes the question moot. | **unverified** (inference) | F8, F10 |
| F12 | Tool workflow: connect over **USB** (Storyous says the LAN version also needs the USB cable plugged in for setup), load paper first (setting fails without paper per [paidui](https://help-jsh.paidui.com/cd57/d68b/56dc)), Basic settings, then DIP settings, then beeper = NO, then Set. | **sibling-model** | [Storyous](https://help.storyous.com/hc/en-gb/articles/32348215779729-Setting-the-printer-beep-sound-software), [paidui (C900/C700)](https://help-jsh.paidui.com/cd57/d68b/56dc) |
| F13 | The tool's "P76 Buzzer Settings" sends `1F 1B 1F 42 65 65 70 n 0A 00` ("Beep", n = 08 or 06). The vendor manual says it is only for "part of the 76 series machines" (dot-matrix), so it is not applicable here. | **verified** for the tool bytes; scope from the vendor manual | F9 binary; [V3.0C manual §5](https://www.iterator.com.ua/ua/images/Instructions/drivers/printer-chekov/Instruction-XPrinter-V3.0C-Testing-tool.pdf) |

Side note: open PR [escpos-printer-db #116](https://github.com/receipt-print-hq/escpos-printer-db/pull/116) writes the cutter-alarm command as `E0 13 14 n 04 02 03 00`, with a trailing `00`. The v4.0.7 tool sends only 10 bytes, without that `00`.

## 3. Opening the case

| # | Finding | Level | Source |
|---|---|---|---|
| F14 | The beeper sound comes out of a round perforated grille in the middle of the **rear panel, above the I/O ports**. The seller labels it "alarm speaker". (The same image swaps the labels on the RJ45 and RJ11 ports, so it is not carefully made.) | **verified** (seller image of the XP-C300H) | AliExpress listing 1005007541271855 rear-view image: [ae01.alicdn.com/kf/Sc5c6ded478214d958f1eb2885cd27cb2d.jpg](https://ae01.alicdn.com/kf/Sc5c6ded478214d958f1eb2885cd27cb2d.jpg), indexed on [manuals.plus/fr/ae/1005007541271855](https://manuals.plus/fr/ae/1005007541271855) |
| F15 | Disassembly (print-head replacement on the "D300M, C300H, D300H" family): screws through the bottom plate, then the black outer shell lifts off the base. The **mainboard is mounted on a sheet-metal plate in the base**, with the DIP block facing the bottom hatch. The plate comes out with its cable harnesses still attached. The head and cutter mechanism is a separate module on ribbon cables. At 480p I could not count the screws reliably; the presenter points to them near the corners of the bottom plate. | **verified** for the family; the exact model on the bench is not stated | Dan'G printer, [youtube.com/watch?v=TTN2smA-7A8](https://www.youtube.com/watch?v=TTN2smA-7A8), 2020-09-24, about 0:00 to 0:35 opening, 1:45 to 2:03 board plate going back in |
| F16 | What the beeper part looks like: **not found.** A round, dome-shaped part on a thin two-wire lead is visible on the bench in F15 at about 0:51 to 0:53, which would fit a small loudspeaker. I cannot confirm what it is or where it mounts. Because the board is in the base and the grille is high on the rear panel, the transducer is probably mounted behind that grille and wired to the board, not soldered onto the board. | **unverified** | F14, F15 |
| F17 | Xprinter describes the C300H alarm as "加长导光柱设计，来单声光报警" (extended light guide, sound and light alarm on new orders). The kitchen sibling D230H/D300H is listed with "内置大音量蜂鸣器" (built-in high-volume buzzer). Neither page says whether it is piezo or magnetic. | **verified** (product copy, no part details) | [xprinter.net/product/521.html](https://www.xprinter.net/product/521.html) (C300H), [xprinter.net/product/77/](https://www.xprinter.net/product/77/) (product list with D230H/D300H) |

Not found despite searching: an XP-C300H or C260 teardown with a clear board photo, a service manual, or an FCC filing. Xprinter's FCC grantee code [2AWYK](https://fccid.io/2AWYK) has no C300H or C260 filing. The nearest 80 mm filing, XP-Q80AS, has internal photos, but they sit behind a click-through check and the Q80AS is a different chassis.

## 4. Disabling it physically, ranked

| Option | What it does | Reversible | Notes |
|---|---|---|---|
| **A. DIP SW-2 OFF** (section 1) | The vendor-designed master beeper switch. The C260 sibling says it overrides software beep settings (F6). | Yes, flip it back | Recommended. No tools, no opening. |
| B. Tape or foam over the rear grille (F14) | Muffles the sound. Does not silence it, because the transducer still radiates inside the case. | Yes | Quick stopgap if the hatch turns out to be missing on the 2025 build. No source measured how much it helps. |
| C. Unplug the speaker lead | Silences it completely, assuming it is on a connector (F16, unverified). | Yes, if it is a plug | Needs the case opened (F15). Connector type and location are not confirmed. |
| D. Cut or desolder | Silences it completely. | Not easily | Only if C turns out to be a soldered lead. |

Risks:

- **Mains voltage: low risk.** The printer runs from an external adapter (AC 100-240 V in, **DC 24 V / 2.5 A** out), so there is no mains wiring inside the case. Verified on the [official spec](https://www.xprinter.net/product/521.html). Unplug the 24 V lead anyway before opening, and watch the cutter blade.
- **Firmware error on a missing buzzer:** I found no source either way. Typical beeper circuits are output-only with no sense line, so the firmware most likely cannot tell. That is my inference (**unverified**).
- **Warranty:** I found no XP-C300H warranty text that I could open and confirm. Option A does not involve opening anything.

## Sources consulted that did not help

- [manuals.plus/asin/B091CGB5QZ](https://manuals.plus/asin/B091CGB5QZ): an AI-written "manual" with wrong specs ("576 dpi", "paper width 198 mm") and no DIP information. Ignore it.
- [device.report/xprinter/c300h](https://device.report/xprinter/c300h): Cloudflare-blocked, and only points at the same Freedelivery PDF.
- Xprinter 80-series programming manual ([PDF](https://v4.cecdn.yun300.cn/100001_2103235147/%E8%8A%AF%E7%83%A880%E7%B3%BB%E5%88%97%E4%B8%AD%E6%96%87%E7%BC%96%E7%A8%8B%E6%89%8B%E5%86%8C.pdf), lists C230H/C300H): only `ESC B` and `ESC C` for the buzzer, which are already known.
- [youtube.com/watch?v=xLDnBLegT1o](https://www.youtube.com/watch?v=xLDnBLegT1o) ("NO POWER Xprinter"): a 58 mm chassis, not relevant.

Downloaded evidence (gitignored, temporary): `.claude/temp/dl-yt/` (video frames), `.claude/temp/dl-testtool/` (tool v4.0.7, extracted, never executed), `.claude/temp/dl-80manual/`, `.claude/temp/buzzer-dl/` (archived listing, DIP table, rear image).

**Next physical step:** at the printer, power off, open the hatch next to the rating label, photo the 8 levers, move SW-2 away from ON, power on, self-test, and log the result as T6 in [PRINTER-SETTINGS.md](PRINTER-SETTINGS.md).
