import assert from "node:assert/strict";
import test from "node:test";
import { select13fImports } from "./thirteen-f-import-policy";

const stub = (accessionNumber: string, reportDate = "2026-09-30", fetchCik = "primary") =>
  ({ accessionNumber, reportDate, fetchCik, filingDate: "2026-11-14" });

test("restores an already stored linked-entity filing without inventing a duplicate quarter", () => {
  const existing = [{ accessionNumber: "linked-old", periodLabel: "Q3 2026", holdingsVersion: 0 }];
  const selected = select13fImports([stub("linked-old", undefined, "linked"), stub("duplicate", undefined, "linked")], existing, "primary", true);
  assert.deepEqual(selected.map(s => s.accessionNumber), ["linked-old"]);
});

test("complete imports are not repeated while legacy imports remain resumable", () => {
  const rows = [
    { accessionNumber: "done", periodLabel: "Q3 2026", holdingsVersion: 1 },
    { accessionNumber: "legacy", periodLabel: "Q2 2026", holdingsVersion: 0 },
  ];
  assert.deepEqual(select13fImports([stub("done"), stub("legacy", "2026-06-30")], rows, "primary", false).map(s => s.accessionNumber), ["legacy"]);
});

test("recent priority selects two distinct quarters; an explicit caller cutoff remains optional", () => {
  const selected = select13fImports([
    stub("older", "2026-03-31"), stub("prior", "2026-06-30"),
    stub("current"), { ...stub("amendment"), filingDate: "2026-11-15" },
    stub("too-old", "2015-12-31"),
  ], [], "primary", true);
  assert.deepEqual(selected.map(s => s.accessionNumber), ["amendment", "prior"]);
  assert.equal(select13fImports([stub("old", "2016-09-30")], [], "primary", false, "2016-11-13").length, 0);
});

test("full imports include pre-XML and older XML quarters without a rolling cutoff", () => {
  const selected = select13fImports([
    stub("xml", "2014-03-31"), stub("text", "2000-03-31"), stub("current"),
  ], [], "primary", false);
  assert.deepEqual(selected.map(s => s.accessionNumber), ["current", "xml", "text"]);
});
