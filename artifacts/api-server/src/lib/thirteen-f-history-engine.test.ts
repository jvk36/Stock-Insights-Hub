import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFundTickerHistory, type HistoryPrice } from "./thirteen-f-history-engine";
import type { SummaryFiling } from "./thirteen-f-summary-engine";
import { MISCELLANEOUS_CUSIP } from "./thirteen-f-retention";

function filing(date: string, shares: number, misc = false): SummaryFiling {
  return {
    id: Number(date.replaceAll("-", "")), fundCik: "1", reportDate: date,
    filingDate: date, totalValue: 10000,
    holdings: [
      ...(shares ? [{ name: "Apple", ticker: "AAPL", cusip: "037833100", shares, marketValue: shares * 10 }] : []),
      { name: "Other", ticker: "OTHER", cusip: "OTHER0001", shares: 1, marketValue: 100 },
      ...(misc ? [{ name: "Miscellaneous", ticker: null, cusip: MISCELLANEOUS_CUSIP, shares: 0, marketValue: 100 }] : []),
    ],
  };
}

test("history is newest first and shows exact adjacent-quarter buys, adds, trims and exits", () => {
  const fs = [
    filing("2025-06-30", 0), filing("2025-09-30", 100), filing("2025-12-31", 150),
    filing("2026-03-31", 75), filing("2026-06-30", 0), filing("2026-09-30", 0),
  ];
  const rows = buildFundTickerHistory(fs, "AAPL", []);
  assert.deepEqual(rows.map(r => r.activity), ["not-held", "sell", "decrease", "increase", "buy", "not-held"]);
  assert.equal(rows[1].sharesChangePct, -100);
  assert.equal(rows[2].sharesChange, -75);
  assert.equal(rows[2].sharesChangePct, -50);
  assert.equal(rows[3].sharesChangePct, 50);
  assert.equal(rows[4].sharesChangePct, null, "new buy has no nonzero percentage denominator");
  assert.equal(rows[2].marketValue, 750);
  assert.equal(rows[2].allocationPct, 7.5);
});

test("classified non-common securities never conceal a common-share exit or Not Held quarter", () => {
  const fs = [filing("2026-03-31", 100), filing("2026-06-30", 0), filing("2026-09-30", 0)];
  for (const f of fs) {
    f.commonHoldingsComplete = true;
    f.holdings.push({
      name: "Apple (Non-common Option CALL:037833100)",
      ticker: "AAPL", cusip: "037833100", shares: 9000, marketValue: 500000,
    });
  }
  const rows = buildFundTickerHistory(fs, "AAPL", []);
  assert.equal(rows[0].activity, "not-held");
  assert.equal(rows[0].shares, 0);
  assert.equal(rows[1].activity, "sell");
  assert.equal(rows[1].sharesChange, -100);
  assert.equal(rows[2].shares, 100);
});

test("a restored filing's non-common summary does not make absence unknown", () => {
  const fs = [filing("2026-06-30", 100, true), filing("2026-09-30", 0, true)];
  for (const f of fs) f.commonHoldingsComplete = true;
  assert.equal(buildFundTickerHistory(fs, "AAPL", [])[0].activity, "sell");
});

test("missing filing quarters are skipped, never bridged to infer activity", () => {
  const rows = buildFundTickerHistory([filing("2026-03-31", 10), filing("2026-09-30", 20)], "AAPL", []);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].shares, 20);
  assert.equal(rows[0].activity, "unavailable");
  assert.equal(rows[0].sharesChange, null);
});

test("a confirmed absent position is Not Held even when the preceding quarter is unavailable", () => {
  const rows = buildFundTickerHistory([filing("2026-03-31", 0, true), filing("2026-06-30", 0)], "AAPL", []);
  assert.equal(rows[0].activity, "not-held");
  assert.equal(rows[0].shares, 0);
  assert.equal(rows[0].sharesChange, null, "missing comparison must not invent a trade");
  assert.equal(rows[1].activity, "unavailable", "a real unidentified tail remains unknown");
  assert.equal(buildFundTickerHistory([filing("2026-06-30", 0)], "AAPL", [])[0].activity, "not-held");
});

test("unrelated unresolved constituents do not hide confirmed zero holdings", () => {
  const fs = [filing("2024-06-30", 0), filing("2024-09-30", 0), filing("2024-12-31", 0), filing("2025-03-31", 10)];
  fs[1].holdings.push({ name: "Unrelated security", ticker: null, cusip: "UNRELATED", shares: 25, marketValue: 500 });
  const rows = buildFundTickerHistory(fs, "AAPL", []);
  assert.deepEqual(rows.map(r => r.activity), ["buy", "not-held", "not-held", "not-held"]);
  assert.equal(rows[1].shares, 0);
  assert.equal(rows[2].shares, 0);
});

test("an unresolved constituent matches an exact identity known from another filing", () => {
  const prior = filing("2026-03-31", 0), current = filing("2026-06-30", 20);
  prior.holdings.push({ name: "Apple", ticker: null, cusip: "037833100", shares: 10, marketValue: 100 });
  const [row, previous] = buildFundTickerHistory([prior, current], "AAPL", []);
  assert.equal(previous.shares, 10);
  assert.equal(row.sharesChange, 10);
  assert.equal(row.activity, "increase");
});

test("unresolved identities remain unknown when there is no exact evidence for the requested ticker", () => {
  const f = filing("2026-03-31", 0);
  f.holdings.push({ name: "Unknown", ticker: null, cusip: "UNKNOWN", shares: 10, marketValue: 100 });
  const [row] = buildFundTickerHistory([f], "AAPL", []);
  assert.equal(row.activity, "unavailable");
  assert.equal(row.shares, null);
});

test("Miscellaneous prevents false new buys and false full exits", () => {
  const rows = buildFundTickerHistory([
    filing("2025-12-31", 0, true), filing("2026-03-31", 20), filing("2026-06-30", 0, true),
  ], "AAPL", []);
  assert.equal(rows[0].shares, null);
  assert.equal(rows[0].activity, "unavailable");
  assert.equal(rows[1].shares, 20);
  assert.equal(rows[1].activity, "unavailable");
  assert.equal(rows[1].sharesChangePct, null);
});

test("latest populated amendment wins with deterministic filing-id tiebreak", () => {
  const original = filing("2026-03-31", 10);
  const amended = { ...filing("2026-03-31", 15), id: original.id + 1, filingDate: "2026-05-15" };
  const rows = buildFundTickerHistory([amended, original], "AAPL", []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].shares, 15);
  assert.equal(rows[0].filingDate, "2026-05-15");
});

test("quarterly price range and close-to-prior-close return are distinct from holdings changes", () => {
  const prices: HistoryPrice[] = [
    { date: "2025-12-31", close: 100, high: 102, low: 98 },
    { date: "2026-01-02", close: 105, high: 110, low: 99 },
    { date: "2026-02-02", close: 108, high: 120, low: 95 },
    { date: "2026-03-31", close: 110, high: 115, low: 100 },
  ];
  const [row] = buildFundTickerHistory([filing("2026-03-31", 10)], "AAPL", prices);
  assert.equal(row.low, 95);
  assert.equal(row.high, 120);
  assert.ok(Math.abs(row.priceChangePct! - 10) < 1e-10);
  assert.equal(row.sharesChangePct, null);
});

test("partial or stale price coverage stays unavailable rather than becoming a full-quarter range", () => {
  const prices: HistoryPrice[] = [{ date: "2026-02-02", close: 100, high: 110, low: 90 }];
  const [row] = buildFundTickerHistory([filing("2026-03-31", 10)], "AAPL", prices);
  assert.equal(row.low, null);
  assert.equal(row.high, null);
  assert.equal(row.priceChangePct, null);
});

test("Berkshire share-class aliases match without merging A and B shares", () => {
  const f = filing("2026-03-31", 0);
  f.holdings.push({ name: "Berkshire A", ticker: "BRK.A", cusip: "BRKA", shares: 2, marketValue: 1500 });
  f.holdings.push({ name: "Berkshire B", ticker: "BRK.B", cusip: "BRKB", shares: 100, marketValue: 500 });
  const [row] = buildFundTickerHistory([f], "BRK-A", []);
  assert.equal(row.shares, 2);
  assert.equal(row.marketValue, 1500);
});

test("Alphabet history follows a GOOG to GOOGL switch without a false exit or new buy", () => {
  const prior = filing("2026-03-31", 0), current = filing("2026-06-30", 0);
  prior.holdings.push({ name: "ALPHABET INC", ticker: "GOOG", cusip: "02079K107", shares: 100, marketValue: 1000 });
  current.holdings.push({ name: "ALPHABET INC", ticker: "GOOGL", cusip: "02079K305", shares: 120, marketValue: 1500 });
  for (const ticker of ["GOOG", "GOOGL"]) {
    const [row, previous] = buildFundTickerHistory([prior, current], ticker, []);
    assert.equal(previous.shares, 100);
    assert.equal(row.shares, 120);
    assert.equal(row.sharesChange, 20);
    assert.equal(row.sharesChangePct, 20);
    assert.equal(row.marketValue, 1500);
    assert.equal(row.allocationPct, 15);
    assert.equal(row.activity, "increase");
  }
});

test("Alphabet history sums both classes before calculating activity and excludes unrelated names", () => {
  const prior = filing("2026-03-31", 0), current = filing("2026-06-30", 0);
  for (const [f, a, c] of [[prior, 100, 200], [current, 200, 100]] as const) {
    f.holdings.push(
      { name: "ALPHABET INC", ticker: "GOOGL", cusip: "02079K305", shares: a, marketValue: a * 10 },
      { name: "ALPHABET INC", ticker: "GOOG", cusip: "02079K107", shares: c, marketValue: c * 12 },
      { name: "ALPHABET INC", ticker: "UNRELATED", cusip: "UNKNOWN", shares: 900, marketValue: 9000 },
    );
  }
  const [row] = buildFundTickerHistory([prior, current], "GOOGL", []);
  assert.equal(row.shares, 300);
  assert.equal(row.marketValue, 3200);
  assert.equal(row.allocationPct, 32);
  assert.equal(row.sharesChange, 0);
  assert.equal(row.sharesChangePct, 0);
  assert.equal(row.activity, "unchanged");
  assert.deepEqual(buildFundTickerHistory([prior, current], "GOOG", []),
    buildFundTickerHistory([prior, current], "GOOGL", []));
});

test("verified Alphabet CUSIPs still match if the ticker is missing", () => {
  const f = filing("2026-03-31", 0);
  f.holdings.push({ name: "ALPHABET INC", ticker: null, cusip: "02079K107", shares: 25, marketValue: 500 });
  const [row] = buildFundTickerHistory([f], "GOOGL", []);
  assert.equal(row.shares, 25);
  assert.equal(row.marketValue, 500);
});
