import { test } from "node:test";
import assert from "node:assert/strict";
import { parseInfoTable } from "./thirteen-f-parser";
import { project13fHoldings, resolved13fTicker, type TickerMapping } from "./cusip-resolution-policy";
import { buildFundTickerHistory } from "./thirteen-f-history-engine";
import { MISCELLANEOUS_CUSIP } from "./thirteen-f-retention";

function entry(cusip: string, title: string, value: number, shares: number, putCall = "") {
  return `<infoTable><nameOfIssuer>SEAPORT ENTMT GROUP INC</nameOfIssuer><titleOfClass>${title}</titleOfClass>
    <cusip>${cusip}</cusip><value>${value}</value><shrsOrPrnAmt><sshPrnamt>${shares}</sshPrnamt>
    <sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt><putCall>${putCall}</putCall></infoTable>`;
}
const rights = entry("812215101", "RIGHT 10/10/2024", 6179285, 2094673);
const common = entry("812215200", "COMMON STOCK", 57435934, 2094673);
const xml = (rows: string) => `<informationTable>${rows}</informationTable>`;

test("Seaport's filed common and rights remain separate regardless of row order", () => {
  for (const rows of [rights + common, common + rights]) {
    const parsed = parseInfoTable(xml(rows), 0.001);
    assert.equal(parsed.holdings.length, 2);
    assert.equal(new Set(parsed.holdings.map(h => h.name)).size, 2, "compatible with the existing per-filing name uniqueness");
    const c = parsed.holdings.find(h => h.cusip === "812215200")!;
    const r = parsed.holdings.find(h => h.cusip === "812215101")!;
    assert.equal(c.name, "SEAPORT ENTMT GROUP INC");
    assert.equal(c.shares, 2094673);
    assert.equal(c.marketValueThousands, 57436);
    assert.equal(r.shares, 2094673);
    assert.equal(r.marketValueThousands, 6179);
    assert.equal(parsed.computedTotalThousands, 63615);
  }
});

test("common shares stay visible and only the exact rights security enters Miscellaneous", () => {
  const rows = parseInfoTable(xml(rights + common), 0.001).holdings.map(h => ({ ...h, ticker: null }));
  const mappings = new Map<string, TickerMapping>([
    ["812215200", { cusip: "812215200", ticker: null, source: "openfigi_ambiguous_v3" }],
    ["812215101", { cusip: "812215101", ticker: "SEG", source: "manual" }],
  ]);
  const projected = project13fHoldings(rows, mappings);
  assert.equal(projected.find(h => h.ticker === "SEG")?.shares, 2094673);
  assert.equal(projected.find(h => h.ticker === "SEG")?.marketValueThousands, 57436);
  assert.equal(projected.find(h => h.cusip === MISCELLANEOUS_CUSIP)?.marketValueThousands, 6179);
  assert.equal(projected.reduce((sum, h) => sum + h.marketValueThousands, 0), 63615);
  assert.equal(resolved13fTicker("812215101", "SEG", mappings), null);
  assert.equal(rows.length, 2, "projection preserves original constituent records");
});

test("Seaport history shows a common-stock buy, excludes rights and preserves their values separately", () => {
  const parsed = parseInfoTable(xml(rights + common), 0.001).holdings;
  const base = { id: 1, fundCik: "1336528", reportDate: "2024-06-30", filingDate: "2024-08-14", totalValue: 12916078000 };
  const other = { name: "Other", cusip: "OTHER", ticker: "OTHER", shares: 1, marketValue: 100 };
  const [row] = buildFundTickerHistory([
    { ...base, holdings: [other] },
    { ...base, id: 2, reportDate: "2024-09-30", filingDate: "2024-11-14", holdings: [other, ...parsed.map(h => ({
      ...h, ticker: resolved13fTicker(h.cusip, null, new Map(), h.name), marketValue: h.marketValueThousands * 1000,
    }))] },
  ], "SEG", []);
  assert.equal(row.activity, "buy");
  assert.equal(row.shares, 2094673);
  assert.equal(row.sharesChange, 2094673);
  assert.equal(row.marketValue, 57436000);
});

test("future rights use the filed class and exact identifier, not a ticker guess", () => {
  const rows = parseInfoTable(xml(entry("123456789", "SUBSCRIPTION RIGHTS", 10, 100) + common), 0.001)
    .holdings.map(h => ({ ...h, ticker: "SEG" }));
  const projected = project13fHoldings(rows, new Map());
  assert.equal(projected.filter(h => h.ticker === "SEG").length, 1);
  assert.ok(projected.some(h => h.cusip === MISCELLANEOUS_CUSIP));
});

test("common-class aggregation, namespace support and option exclusion remain unchanged", () => {
  const rows = common + entry("812215200", "COMMON STOCK", 1000, 10) + entry("812215200", "COMMON STOCK", 1000, 10, "CALL");
  const namespaced = xml(rows).replace(/<(\/?)([A-Za-z])/g, "<$1ns1:$2");
  const parsed = parseInfoTable(namespaced, 0.001);
  assert.equal(parsed.holdings.length, 1);
  assert.equal(parsed.holdings[0].shares, 2094683);
  assert.equal(parsed.holdings[0].marketValueThousands, 57437);
});
