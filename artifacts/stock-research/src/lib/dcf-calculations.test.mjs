import assert from "node:assert/strict";
import { calculateDcf, calculateReverseDcf, dcfInputError } from "./dcf-calculations.ts";

const base = {
  g1: 4,
  g2: 3,
  g3: 2,
  termG: 1,
  discount: 10,
  cashFlow: 5,
  shares: 1,
  netDebt: 0,
};

const affo = calculateDcf(base);
assert.ok(affo);
assert.equal(affo.intrinsicValue, affo.totalPV);

const fcf = calculateDcf({
  ...base,
  cashFlow: 5_000_000_000,
  shares: 1_000_000_000,
  netDebt: 2_000_000_000,
});
const noDebt = calculateDcf({
  ...base,
  cashFlow: 5_000_000_000,
  shares: 1_000_000_000,
  netDebt: 0,
});
assert.ok(fcf && noDebt);
assert.equal(noDebt.intrinsicValue - fcf.intrinsicValue, 2);
assert.equal(calculateDcf({ ...base, cashFlow: 0 }), null);
assert.equal(calculateDcf({ ...base, discount: 1 }), null);

for (const cashFlow of [-5, 0, NaN, Infinity]) {
  assert.equal(calculateDcf({ ...base, cashFlow }), null);
  const reverse = calculateReverseDcf({ ...base, cashFlow }, 50);
  assert.equal(reverse.result, null);
  assert.match(reverse.error, /cash flow/i);
}
assert.match(dcfInputError({ ...base, cashFlow: -5 }), /negative/);
assert.doesNotMatch(dcfInputError({ ...base, cashFlow: -5 }), /discount/);
assert.match(dcfInputError({ ...base, cashFlow: 0 }), /zero/);
assert.match(dcfInputError({ ...base, cashFlow: -1 }, "AFFO per share"), /AFFO per share is negative/);
for (const discount of [0, 1]) {
  const params = { ...base, discount };
  assert.equal(calculateDcf(params), null);
  const reverse = calculateReverseDcf(params, 50);
  assert.equal(reverse.result, null);
  assert.match(reverse.error, /discount rate must be greater/);
}
for (const patch of [{ shares: -1 }, { shares: 0 }, { discount: NaN }, { termG: Infinity }, { g1: -100 }, { g2: NaN }, { netDebt: NaN }]) {
  assert.equal(calculateDcf({ ...base, ...patch }), null);
}
for (const patch of [{ shares: -1 }, { shares: 0 }, { discount: NaN }, { termG: Infinity }, { netDebt: NaN }]) {
  assert.equal(calculateReverseDcf({ ...base, ...patch }, 50).result, null);
}
for (const price of [0, -5, NaN, Infinity]) {
  const reverse = calculateReverseDcf(base, price);
  assert.equal(reverse.result, null);
  assert.match(reverse.error, /positive current share price/);
}
// Known FCF and AFFO valuations must be recovered, including legitimate negative growth.
for (const params of [
  { ...base, g1: 10, g2: 5, g3: 3 },
  { ...base, g1: -10, g2: -5, g3: -3 },
  { ...base, cashFlow: 5e9, shares: 1e9, netDebt: 2e9, g1: 20, g2: 10, g3: 6 },
]) {
  const forward = calculateDcf(params);
  assert.ok(forward);
  const reverse = calculateReverseDcf(params, forward.intrinsicValue);
  assert.equal(reverse.error, null);
  assert.ok(reverse.result);
  assert.ok(Math.abs(reverse.result.impliedG1 - params.g1) < 0.000001);
  assert.ok(Math.abs(reverse.result.intrinsicValue - forward.intrinsicValue) < 0.000001);
}
for (const price of [0.000001, 1e20]) {
  const reverse = calculateReverseDcf(base, price);
  assert.equal(reverse.result, null);
  assert.match(reverse.error, /search range/);
}
const negativeTarget = calculateReverseDcf({ ...base, netDebt: -1000 }, 5);
assert.equal(negativeTarget.result, null);
assert.match(negativeTarget.error, /nonpositive cash-flow value/);

console.log("FCF/AFFO DCF and Reverse DCF: validation, specific reasons, solver bounds and round-trip checks passed");