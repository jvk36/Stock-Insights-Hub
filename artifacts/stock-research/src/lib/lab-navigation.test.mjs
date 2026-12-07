import assert from "node:assert/strict";
import { FUNDAMENTAL_VIEWS, fundamentalView, labTickerHref } from "./lab-navigation.ts";

for (const view of FUNDAMENTAL_VIEWS) {
  const href = labTickerHref("ANT", `?fundamentals=${view}`);
  assert.equal(href, `/stock/ANT?fundamentals=${view}`);
  assert.equal(fundamentalView(href.split("?")[1]), view);
}
for (const query of [
  "lab=models&model=nav",
  "lab=models&model=graham",
  "lab=analysis&analysis=reverse-dcf",
  "lab=analysis&analysis=volatility",
  "lab=risk&risk=drawdowns",
  "lab=performance&performance=cagr",
  "lab=portfolio&portfolio=correlation",
]) {
  assert.equal(labTickerHref("SPCX", `?${query}`), `/stock/SPCX?${query}`);
}
assert.equal(labTickerHref("META", ""), "/stock/META");
assert.equal(fundamentalView(""), "overview");
assert.equal(fundamentalView("?fundamentals=unknown"), "overview");
assert.equal(labTickerHref("BRK/B", "?fundamentals=board-leadership"), "/stock/BRK%2FB?fundamentals=board-leadership");
console.log("Lab ticker-navigation tests passed");
