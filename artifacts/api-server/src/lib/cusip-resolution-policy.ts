import { MISCELLANEOUS_CUSIP } from "./thirteen-f-retention";
import { isNonCommon13f } from "./thirteen-f-security";

// Verified against OpenFIGI's exact ID_CUSIP + US equity mapping. These also
// correct existing records immediately while the background audit progresses.
export const VERIFIED_CUSIP_TICKERS: Record<string, string> = {
  "464287630": "IWN",
  "922042742": "VT",
  "921943858": "VEA",
  "19762B202": "XCEM",
  "812215200": "SEG", // Seaport common stock; distinct from its subscription rights.
  "14161W105": "CDLX", // Cardlytics common stock (pre-June 8, 2026 1-for-10 reverse split; still reported on some 13Fs).
  "14161W303": "CDLX", // Cardlytics common stock (post-June 8, 2026 1-for-10 reverse split).
  "866966104": "SUNB", // Sunbelt Rentals Holdings, Inc. (fka Ashtead Group plc; NYSE primary listing Mar 2, 2026).
  "CREST6610": "SUNB", // Sunbelt Rentals Holdings ORD (CREST depositary interest).
};
/** Class identity comes from the filing, never an issuer-name guess. */
export function is13fRights(holding: { cusip: string; name: string }): boolean {
  const cusip = holding.cusip.trim().toUpperCase();
  return cusip === "812215101" || holding.name.endsWith(` (Rights:${cusip})`);
}
export const FIGI_MATCHED = "openfigi_us_v1";
// Retry old negative results: v1 incorrectly queried CINS as ID_CUSIP.
export const FIGI_UNMATCHED = "openfigi_no_match_v2";
// v3 also retries ambiguity caused by obsolete/unlisted ticker aliases.
export const FIGI_AMBIGUOUS = "openfigi_ambiguous_v3";
export interface TickerMapping { cusip: string; ticker: string | null; source: string; updatedAt?: Date }
export interface FigiResolution {
  status: "matched" | "unmatched" | "ambiguous" | "temporary";
  ticker: string | null;
  reason?: string;
}

/** Convert US share-class notation only. NEVER strip a foreign exchange suffix. */
export function usTicker(raw: unknown, confirmedUs = false): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toUpperCase();
  if (/^[A-Z][A-Z0-9]{0,11}$/.test(s)) return s;
  if (/^[A-Z]{1,5}-[A-Z]$/.test(s)) return s;
  if (/^[A-Z]{1,5}[./][A-Z]$/.test(s) && (confirmedUs || /^(BRK|BF)[./][AB]$/.test(s))) return s.replace(/[./]/, "-");
  return null;
}
export function isTerminalUnmatched(mapping: TickerMapping | undefined): boolean {
  return !!mapping && mapping.ticker === null
    && [FIGI_UNMATCHED, FIGI_AMBIGUOUS].includes(mapping.source);
}
export function isTrustedMapping(mapping: TickerMapping): boolean {
  return !!mapping.ticker && ["manual", "override", "openfigi", FIGI_MATCHED].includes(mapping.source);
}
/** Resolve identity without grouping or dropping constituents. Strategy
 * comparisons must retain unmatched shares and values to avoid fictitious buys.
 */
export function resolved13fTicker(cusip: string, storedTicker: string | null, mappings: Map<string, TickerMapping>, name = ""): string | null {
  const key = cusip.trim().toUpperCase();
  if (isNonCommon13f({ cusip: key, name })) return null;
  const mapping = mappings.get(key);
  return VERIFIED_CUSIP_TICKERS[key] ?? (mapping && isTrustedMapping(mapping)
    ? mapping.ticker : isTerminalUnmatched(mapping) ? null : usTicker(storedTicker));
}
export function parseFigiResolution(job: unknown): FigiResolution {
  if (!job || typeof job !== "object") return { status: "temporary", ticker: null, reason: "Invalid mapping response." };
  const j = job as { data?: Record<string, unknown>[]; error?: string; warning?: string };
  const message = String(j.warning ?? j.error ?? "");
  if (!j.data) {
    if (/no (identifier|figi|instrument).*found|no matching.*found/i.test(message)) {
      return { status: "unmatched", ticker: null, reason: message };
    }
    return { status: "temporary", ticker: null, reason: message || "Mapping result is incomplete." };
  }
  if (!Array.isArray(j.data) || j.data.length === 0) return { status: "temporary", ticker: null, reason: "Empty mapping response." };
  const equities = j.data.filter(d => d.exchCode === "US" && d.marketSector === "Equity"
    && !/option|future|warrant|right/i.test(String(d.securityType ?? "")));
  const tickers = new Set(equities.map(d => usTicker(d.ticker, true)).filter((t): t is string => t !== null));
  // A valid-looking candidate must not win over a second unsupported symbol.
  if (equities.length && tickers.size === 1 && equities.every(d => usTicker(d.ticker, true) !== null)) {
    return { status: "matched", ticker: [...tickers][0]! };
  }
  return { status: "ambiguous", ticker: null, reason: "No unique supported US equity ticker for this CUSIP." };
}

type Position = { name: string; ticker: string | null; cusip: string; marketValueThousands: number; shares: number };
/** Read-only, per-filing projection. Original constituent rows remain in storage.
 * Only explicitly classified non-common securities enter Miscellaneous.
 * An unresolved common-share ticker stays visible under its issuer/CUSIP.
 * Legacy aggregate tails are not relabeled as non-common securities.
 */
export function project13fHoldings<T extends Position>(rows: T[], mappings: Map<string, TickerMapping>, combineAlphabet = false): T[] {
  const kept: T[] = [];
  let misc: T | null = null;
  for (const raw of rows) {
    const cusip = raw.cusip.trim().toUpperCase();
    if (cusip === MISCELLANEOUS_CUSIP) continue;
    if (isNonCommon13f(raw)) {
      if (!misc) misc = { ...raw, name: "Miscellaneous", cusip: MISCELLANEOUS_CUSIP, ticker: null, shares: 0 };
      else misc.marketValueThousands += raw.marketValueThousands;
      continue;
    }
    // Curated historical mappings remain authoritative, including legitimate
    // non-US listings. Unverified Yahoo suffixes do not become tradable symbols.
    const ticker = resolved13fTicker(cusip, raw.ticker, mappings, raw.name);
    kept.push({ ...raw, ticker });
  }
  // Preserve the comparative sheet's deliberate GOOG/GOOGL aggregation, not a
  // global ticker alias. Raw storage, ownership and summary views keep classes.
  const projected: T[] = [];
  let alphabet: T | null = null;
  for (const h of kept) {
    if (combineAlphabet && ["02079K107", "02079K305"].includes(h.cusip)) {
      if (alphabet) {
        alphabet.shares += h.shares;
        alphabet.marketValueThousands += h.marketValueThousands;
      } else {
        alphabet = { ...h, cusip: "02079K305", name: h.name.replace(/ \(CUSIP:[A-Z0-9]+\)$/, "") };
        projected.push(alphabet);
      }
    } else projected.push(h);
  }
  if (misc) projected.push(misc);
  return projected;
}
