import { test } from "node:test";
import assert from "node:assert/strict";
import { researchTab, resumeResearchTab } from "./research-tab-memory";
import { sortHolders } from "./holder-sorting";

test("main tabs resume remembered ticker, subview and history query", () => {
  const saved = { blueprint: "/13f/berkshire-hathaway?history=AAPL", lab: "/stock/META?lab=risk&risk=volatility" };
  assert.equal(resumeResearchTab("/stock/META", "/13f", saved), saved.blueprint);
  assert.equal(resumeResearchTab("/13f/ticker/AAPL", "/stock", saved), saved.lab);
  assert.equal(resumeResearchTab("/indexes", "/stock", saved), saved.lab);
});

test("same-section back links and explicit deep links do not resume an unrelated saved page", () => {
  const saved = { blueprint: "/13f/ticker/AAPL", lab: "/stock/META?lab=risk" };
  assert.equal(resumeResearchTab("/13f/berkshire-hathaway", "/13f", saved), "/13f");
  assert.equal(resumeResearchTab("/13f", "/stock/CSCO", saved), "/stock/CSCO");
  assert.equal(resumeResearchTab("/stock/META", "/13f/new-fund", saved), "/13f/new-fund");
  assert.equal(resumeResearchTab("/stock/META", "/indexes", saved), "/indexes");
});

test("first visits and invalid saved destinations fall back to literal main tab", () => {
  assert.equal(resumeResearchTab("/indexes", "/stock", {}), "/stock");
  assert.equal(resumeResearchTab("/indexes", "/13f", { blueprint: "/stock/META" }), "/13f");
  assert.equal(researchTab("/stock-watch"), null);
  assert.equal(researchTab("/13f-other"), null);
});

const holders = [
  { fundName: "Zulu", fundCik: "3", marketValue: 900, portfolioPct: 2 },
  { fundName: "Alpha", fundCik: "1", marketValue: 100, portfolioPct: 8 },
  { fundName: "Middle", fundCik: "2", marketValue: 500, portfolioPct: 4 },
];
test("current holders default to descending value and support both directions on all three columns", () => {
  const names = (column: "fund" | "value" | "allocation", direction: "asc" | "desc") =>
    sortHolders(holders, column, direction).map(h => h.fundName);
  assert.deepEqual(names("value", "desc"), ["Zulu", "Middle", "Alpha"]);
  assert.deepEqual(names("value", "asc"), ["Alpha", "Middle", "Zulu"]);
  assert.deepEqual(names("fund", "asc"), ["Alpha", "Middle", "Zulu"]);
  assert.deepEqual(names("fund", "desc"), ["Zulu", "Middle", "Alpha"]);
  assert.deepEqual(names("allocation", "desc"), ["Alpha", "Middle", "Zulu"]);
  assert.deepEqual(names("allocation", "asc"), ["Zulu", "Middle", "Alpha"]);
  assert.equal(holders[0].fundName, "Zulu", "source order is unchanged");
});

test("tied values use deterministic fund name and identifier ordering", () => {
  const ties = [
    { fundName: "Same", fundCik: "2", marketValue: 100, portfolioPct: 5 },
    { fundName: "Same", fundCik: "1", marketValue: 100, portfolioPct: 5 },
  ];
  assert.deepEqual(sortHolders(ties, "value", "desc").map(h => h.fundCik), ["1", "2"]);
});
