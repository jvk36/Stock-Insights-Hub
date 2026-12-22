import assert from "node:assert/strict";
import test from "node:test";
import { parseLegacy13f } from "./thirteen-f-legacy-parser";
import { isNonCommon13f } from "./thirteen-f-security";

const summary = (count: number, value: number) => `Form 13F Information Table Entry Total: ${count}
Form 13F Information Table Value Total: $${value}\n`;
const envelope = (text: string) => `<DOCUMENT>\n<TYPE>13F-HR\n<TEXT>\n${text}\n</TEXT>\n</DOCUMENT>`;
const marker = "<S>               <C>      <C>          <C>        <C>          <C>";
const row = (name: string, title: string, cusip: string, value: string, shares: string, rest = "") =>
  name.padEnd(18) + title.padEnd(9) + cusip.padEnd(13) + value.padStart(10) + " " + shares.padStart(12) + " " + rest;

test("legacy split CUSIPs, wrapped issuers and blank repeated allocation rows preserve complete totals", () => {
  const raw = envelope(summary(3, 750) + `<TABLE>\n${marker}
American
${row("  Express Co.", "Com", "025816 10 9", "100", "200")}
${row("", "", "", "350", "700")}
${row("Acme Inc", "COM", "123456789", "300", "400")}
</TABLE>`);
  const result = parseLegacy13f(raw);
  assert.equal(result.holdings.length, 2);
  assert.deepEqual(result.holdings[0], { name: "American Express Co.", cusip: "025816109", marketValueThousands: 450, shares: 900 });
  assert.equal(result.computedTotalThousands, 750);
});

test("HTML holdings preserve common shares and classify options and rights separately", () => {
  const rows = [
    ["Acme", "COM", "123456789", "$", "100", "200", "SH", ""],
    ["Acme", "COM", "123456789", "$", "50", "100", "SH", "CALL"],
    ["Acme", "RIGHTS", "123456798", "$", "25", "10", "SH", ""],
  ];
  const result = parseLegacy13f(envelope(`<p>${summary(3, 175)}</p><table>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`));
  assert.equal(result.holdings.length, 3);
  assert.equal(result.holdings.filter(isNonCommon13f).length, 2);
  assert.equal(result.computedTotalThousands, 175);
});

test("legacy table-marker layout and dollar-valued cover do not inflate $000 holdings", () => {
  const result = parseLegacy13f(envelope(summary(1, 100000) + `<TABLE>           <C>      <C>          <C>        <C>
${row("Acme", "COM", "123456789", "100", "200")}
</TABLE>`));
  assert.equal(result.computedTotalThousands, 100);
});

test("different CUSIPs with the same issuer retain distinct positions", () => {
  const result = parseLegacy13f(envelope(summary(2, 200) + `<TABLE>\n${marker}\n`
    + row("Acme", "COM", "123456789", "100", "200") + "\n"
    + row("Acme", "CL B", "123456798", "100", "200") + "\n</TABLE>"));
  assert.equal(result.holdings.length, 2);
  assert.equal(new Set(result.holdings.map(h => h.name)).size, 2);
});

test("manager-assigned legacy identifiers are preserved without inventing CUSIPs", () => {
  const result = parseLegacy13f(envelope(summary(1, 0) + `<TABLE>\n${marker}\n`
    + row("Escrow Acme", "COM", "14148095T", "0", "25000") + "\n</TABLE>"));
  assert.equal(result.holdings[0].cusip, "14148095T");
  assert.equal(result.holdings[0].shares, 25000);
});

test("incomplete or unreconciled legacy filings fail instead of being marked complete", () => {
  const table = `<TABLE>\n${marker}\n${row("Acme", "COM", "123456789", "100", "200")}\n</TABLE>`;
  assert.throws(() => parseLegacy13f(envelope(summary(2, 200) + table)), /Incomplete/);
  assert.throws(() => parseLegacy13f(envelope(summary(1, 500) + table)), /reconcile/);
  assert.throws(() => parseLegacy13f(envelope(table)), /verify parsing completeness/);
  assert.throws(() => parseLegacy13f("unsupported report"), /No supported/);
});

test("blank cover summary with clean table header and single-space class parses completely", () => {
  const raw = envelope(`Form 13F Information Table Entry Total:
Form 13F Information Table Value Total: $
NAME OF ISSUER  TITLE OF CLASS  CUSIP       VALUE   SHRS OR  SH/  PUT/INVESTMENT
                                         (x$1000)  PRN AMT  PRN  CALL DISCRETION
Core Laboratories Nv Common    N22717107       979      7099  SH          Sole
Apple Inc            Common    037833100    171858    388265  SH          Sole`);
  const result = parseLegacy13f(raw);
  assert.equal(result.holdings.length, 2);
  assert.equal(result.holdings[0].name, "Core Laboratories Nv");
  assert.equal(result.holdings[0].cusip, "N22717107");
  assert.equal(result.computedTotalThousands, 172837);
});

test("excel-stripped 8-digit CUSIPs, 7-char SEDOLs, and dash zero values parse in dashed tables", () => {
  const raw = envelope(summary(3, 1200) + `
NAME OF ISSUER                 TITLE OF CLASS   CUSIP     VALUE   SHARES
------------------------------ ---------------- --------- ------- --------
American Express               COM              25816109    1000    10000 SH       SOLE
Heineken Holdings ADR          ADR              B0DM8G4      200     5000 SH       SOLE
Cormedix Inc                   *W EXP 03/24/15  21900C118      -   390720 SH       SOLE`);
  const result = parseLegacy13f(raw);
  assert.equal(result.holdings.length, 3);
  assert.equal(result.holdings[0].cusip, "025816109");
  assert.equal(result.holdings[1].cusip, "B0DM8G4");
  assert.equal(result.holdings[2].marketValueThousands, 0);
  assert.equal(result.computedTotalThousands, 1200);
});

test("space-separated totals, billion cover totals, D-prefixed rows, and blank class cells reconcile", () => {
  const bg = envelope(`Form 13F Information Table Entry Total : 3
Form 13F Information Table Value Total : $1 500 000
NAME OF ISSUER                 -TITLE OF CLASS- --CUSIP-- x$1000  PRN AMT
D AIG                          COM NEW          026874784    500    10000 SH SOLE
D Apple Inc                    COM              037833100    500     1000 SH SOLE
D Altera Corp                  COM              021441100    500    15000 SH SOLE`);
  const bgRes = parseLegacy13f(bg);
  assert.equal(bgRes.holdings[0].name, "AIG");
  assert.equal(bgRes.computedTotalThousands, 1500);

  const davis = envelope(`Form 13F Information Table Entry Total: 2
Form 13F Information Table Value Total: $1.5 Billion
<TABLE>
${marker}
${row("TAL Ed Group", "REP STG COM", "874080104", "1000000", "2000000")}
${row("Vanguard 500", "", "922908710", "500000", "1000000")}
</TABLE>`);
  const davisRes = parseLegacy13f(davis);
  assert.equal(davisRes.holdings[0].cusip, "874080104");
  assert.equal(davisRes.holdings[1].cusip, "922908710");
  assert.equal(davisRes.computedTotalThousands, 1500000);
});

test("raw-dollar legacy table without thousands header normalizes to $000", () => {
  const raw = envelope(`SECURITY\tCLASS\tCUSIP\tMARKET VALUE\tQTY
PFIZER INC\tCOM\t717081103\t74,240,000\t2,572,436
CITIGROUP INC\tCOM\t172967101\t60,871,275\t1,375,933
BRISTOL MYERS SQUIBB\tCOM\t110122108\t17,070,237\t414,427
BP PLC\tCOM\t55622104\t3,239,775\t76,500
BANK OF AMERICA\tCOM\t60505104\t696,537\t57,187`);
  const result = parseLegacy13f(raw);
  assert.equal(result.holdings.length, 5);
  assert.equal(result.holdings[0].marketValueThousands, 74240);
  assert.equal(result.computedTotalThousands, 156118);
});
