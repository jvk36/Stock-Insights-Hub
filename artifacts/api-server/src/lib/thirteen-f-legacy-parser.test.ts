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
