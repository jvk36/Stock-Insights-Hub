import { canonicalTicker } from "./thirteen-f-summary-engine";
import { MISCELLANEOUS_CUSIP } from "./thirteen-f-retention";
import { isNonCommon13f } from "./thirteen-f-security";

export interface MatchableHolding {
  name: string;
  ticker: string | null;
  cusip: string;
}

// Known CUSIP succession chains from corporate reorganisations / rebrands.
// Each entry maps an OLD cusip → its direct SUCCESSOR cusip.
const CUSIP_SUCCESSOR: Record<string, string> = {
  "531229409": "531229722", // Liberty Media Corp Delaware → Liberty Media Corp Del (new series, Q2→Q3 2023)
  "531229722": "530909100", // Liberty Media Corp Del → Liberty Live Holdings (Q3→Q4 2025)
};
const CUSIP_PREDECESSOR: Record<string, string> = Object.fromEntries(
  Object.entries(CUSIP_SUCCESSOR).map(([old, succ]) => [succ, old]),
);

function walkChain(
  cusip: string,
  map: Map<string, unknown>,
  direction: "successor" | "predecessor",
): string | null {
  const lookup = direction === "successor" ? CUSIP_SUCCESSOR : CUSIP_PREDECESSOR;
  let cur = cusip;
  for (let i = 0; i < 10; i++) {
    const next = lookup[cur];
    if (!next) break;
    if (map.has(next)) return next;
    cur = next;
  }
  return null;
}

/** Strips legal suffixes and share-class markers so renames/class switches align. */
export function normalizeHoldingName(name: string): string {
  return name
    .toUpperCase()
    .replace(/ \(CUSIP:[A-Z0-9]+\)$/, "")
    .replace(/\b(CORPORATION|INCORPORATED)\b/g, "")
    .replace(/\b(INC|CORP|LTD|CO|PLC|LLC|LP|NV|AG|SA|SCA|ORD)\b\.?/g, "")
    .replace(/\b(CLASS|CL)\s+[A-C]\b/g, "")
    .replace(/\b(NEW|OLD|HOLDINGS|HLDGS|GROUP|SWITZ|DEL|COM)\b/g, "")
    .replace(/[^A-Z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Pairs current-quarter and prior-quarter holdings across CUSIP reorganizations,
 * ticker continuity, and normalized issuer names so surviving positions are not
 * split into a false "New" position and a false "Exited" position.
 */
export function matchQuarterHoldings<T extends MatchableHolding>(
  currentHoldings: T[],
  priorHoldings: T[],
): Array<[T | null, T | null]> {
  const currentByCusip = new Map(currentHoldings.map((h) => [h.cusip, h]));
  const priorByCusip = new Map(priorHoldings.map((h) => [h.cusip, h]));

  const currentUnmatched = currentHoldings.filter((h) => !priorByCusip.has(h.cusip));
  const priorUnmatched = priorHoldings.filter((h) => !currentByCusip.has(h.cusip));

  const currentConsumed = new Set<string>();
  const priorConsumed = new Set<string>();
  const fallbackPairs: Array<[T, T]> = [];

  const pair = (curr: T, prior: T) => {
    fallbackPairs.push([curr, prior]);
    currentConsumed.add(curr.cusip);
    priorConsumed.add(prior.cusip);
  };

  // Pass 1 — explicit CUSIP succession chains (e.g. Liberty Media → Liberty Live Holdings)
  for (const curr of currentUnmatched) {
    if (currentConsumed.has(curr.cusip)) continue;
    const predCusip = walkChain(curr.cusip, priorByCusip, "predecessor");
    if (predCusip && !priorConsumed.has(predCusip)) {
      const prior = priorByCusip.get(predCusip);
      if (prior) pair(curr, prior);
    }
  }
  for (const prior of priorUnmatched) {
    if (priorConsumed.has(prior.cusip)) continue;
    const succCusip = walkChain(prior.cusip, currentByCusip, "successor");
    if (succCusip && !currentConsumed.has(succCusip)) {
      const curr = currentByCusip.get(succCusip);
      if (curr) pair(curr, prior);
    }
  }

  // Pass 2 — canonical ticker match for common-share holdings whose CUSIP changed
  // (e.g. ExxonMobil 30231G102 → 30233Q108, Ferguson G3421J106 → 31488V107, TEVA ADR → ordinary)
  const currByTicker = new Map<string, T[]>();
  const priorByTicker = new Map<string, T[]>();
  for (const h of currentUnmatched) {
    if (currentConsumed.has(h.cusip) || h.cusip === MISCELLANEOUS_CUSIP || isNonCommon13f(h)) continue;
    const t = canonicalTicker(h.ticker);
    if (!t) continue;
    const list = currByTicker.get(t) ?? [];
    list.push(h);
    currByTicker.set(t, list);
  }
  for (const h of priorUnmatched) {
    if (priorConsumed.has(h.cusip) || h.cusip === MISCELLANEOUS_CUSIP || isNonCommon13f(h)) continue;
    const t = canonicalTicker(h.ticker);
    if (!t) continue;
    const list = priorByTicker.get(t) ?? [];
    list.push(h);
    priorByTicker.set(t, list);
  }
  for (const [ticker, currList] of currByTicker) {
    const priorList = priorByTicker.get(ticker);
    if (currList.length === 1 && priorList?.length === 1) {
      pair(currList[0]!, priorList[0]!);
    }
  }

  // Pass 3 — normalized name (exact and spaceless fallback when >= 5 chars)
  const priorByNormName = new Map<string, T>();
  const priorByCompactName = new Map<string, T>();
  for (const h of priorUnmatched) {
    if (priorConsumed.has(h.cusip) || h.cusip === MISCELLANEOUS_CUSIP || isNonCommon13f(h)) continue;
    const norm = normalizeHoldingName(h.name);
    if (norm && !priorByNormName.has(norm)) priorByNormName.set(norm, h);
    const compact = norm.replace(/\s+/g, "");
    if (compact.length >= 5 && !priorByCompactName.has(compact)) priorByCompactName.set(compact, h);
  }
  for (const curr of currentUnmatched) {
    if (currentConsumed.has(curr.cusip) || curr.cusip === MISCELLANEOUS_CUSIP || isNonCommon13f(curr)) continue;
    const norm = normalizeHoldingName(curr.name);
    const compact = norm.replace(/\s+/g, "");
    const matched = (norm ? priorByNormName.get(norm) : undefined)
      ?? (compact.length >= 5 ? priorByCompactName.get(compact) : undefined);
    if (matched && !priorConsumed.has(matched.cusip)) {
      pair(curr, matched);
    }
  }

  // Union of remaining CUSIPs + fallback pairs
  const allCusips = new Set([...currentByCusip.keys(), ...priorByCusip.keys()]);
  for (const [curr, prior] of fallbackPairs) {
    allCusips.delete(curr.cusip);
    allCusips.delete(prior.cusip);
  }

  const pairs: Array<[T | null, T | null]> = [...allCusips].map((cusip) => [
    currentByCusip.get(cusip) ?? null,
    priorByCusip.get(cusip) ?? null,
  ]);
  for (const [curr, prior] of fallbackPairs) {
    pairs.push([curr, prior]);
  }
  return pairs;
}
