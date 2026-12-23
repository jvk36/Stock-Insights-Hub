import assert from "node:assert/strict";
import test from "node:test";
import { matchQuarterHoldings } from "./thirteen-f-holdings-matcher";

test("pairs CUSIP and issuer-name reorganization when ticker matches (ExxonMobil XOM)", () => {
  const curr = [{ name: "EXXONMOBIL HOLDINGS CORP", ticker: "XOM", cusip: "30233Q108", shares: 33176 }];
  const prior = [{ name: "EXXON MOBIL CORP", ticker: "XOM", cusip: "30231G102", shares: 57176 }];
  const pairs = matchQuarterHoldings(curr, prior);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]![0]?.cusip, "30233Q108");
  assert.equal(pairs[0]![1]?.cusip, "30231G102");
});

test("pairs CUSIP reorganization by spaceless normalized name even when ticker is null", () => {
  const curr = [{ name: "EXXONMOBIL HOLDINGS CORP", ticker: null, cusip: "30233Q108" }];
  const prior = [{ name: "EXXON MOBIL CORP", ticker: null, cusip: "30231G102" }];
  const pairs = matchQuarterHoldings(curr, prior);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]![0]?.cusip, "30233Q108");
  assert.equal(pairs[0]![1]?.cusip, "30231G102");
});

test("preserves exact CUSIP match and does not falsely merge unrelated new positions", () => {
  const curr = [
    { name: "APPLE INC", ticker: "AAPL", cusip: "037833100" },
    { name: "NVIDIA CORP", ticker: "NVDA", cusip: "67066G104" },
  ];
  const prior = [
    { name: "APPLE INC", ticker: "AAPL", cusip: "037833100" },
  ];
  const pairs = matchQuarterHoldings(curr, prior);
  assert.equal(pairs.length, 2);
  const nvda = pairs.find(([c]) => c?.ticker === "NVDA");
  assert.equal(nvda?.[1], null);
});

test("follows explicit CUSIP succession chains for rebrands without matching tickers", () => {
  const curr = [{ name: "LIBERTY LIVE HOLDINGS", ticker: null, cusip: "530909100" }];
  const prior = [{ name: "LIBERTY MEDIA CORP DEL", ticker: null, cusip: "531229722" }];
  const pairs = matchQuarterHoldings(curr, prior);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]![0]?.cusip, "530909100");
  assert.equal(pairs[0]![1]?.cusip, "531229722");
});
