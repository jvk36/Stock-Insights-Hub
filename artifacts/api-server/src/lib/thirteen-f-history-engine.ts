import type { ThirteenFFundTickerQuarter } from "@workspace/api-zod";
import { canonicalTicker, precedingQuarter, type SummaryFiling } from "./thirteen-f-summary-engine";
import { MISCELLANEOUS_CUSIP } from "./thirteen-f-retention";
import { isNonCommon13f } from "./thirteen-f-security";

export type HistoryPrice = { date: string; high: number | null; low: number | null; close: number | null };
const finite = (v: number | null): v is number => v !== null && Number.isFinite(v);

/** Verified, comparable share classes and 1-for-1 renames only; never group by generic issuer names. */
export function fundHistorySecurity(ticker: string) {
  const symbol = canonicalTicker(ticker);
  if (symbol === "GOOG" || symbol === "GOOGL") {
    return { tickers: ["GOOG", "GOOGL"], cusips: ["02079K107", "02079K305"] };
  }
  if (symbol === "SUNB" || symbol === "ASHTF") {
    return { tickers: ["SUNB", "ASHTF"], cusips: ["866966104", "CREST6610", "G05320109"] };
  }
  return { tickers: symbol ? [symbol] : [], cusips: [] as string[] };
}

/** All filing values are USD. Never interpret an unidentified retained tail as zero holdings. */
export function buildFundTickerHistory(filings: SummaryFiling[], ticker: string, prices: HistoryPrice[]): ThirteenFFundTickerQuarter[] {
  const security = fundHistorySecurity(ticker);
  const latest = new Map<string, SummaryFiling>();
  for (const f of filings) {
    const old = latest.get(f.reportDate);
    if (!old || f.filingDate > old.filingDate || (f.filingDate === old.filingDate && f.id > old.id)) latest.set(f.reportDate, f);
  }
  // Exact identities remain usable in quarters where a constituent's ticker
  // is unresolved. Do not infer identities from generic issuer names.
  const knownCusips = new Set(security.cusips);
  for (const f of latest.values()) {
    for (const h of f.holdings) {
      if (h.cusip !== MISCELLANEOUS_CUSIP && !isNonCommon13f(h) && security.tickers.includes(canonicalTicker(h.ticker) ?? "")) {
        knownCusips.add(h.cusip);
      }
    }
  }
  const snapshot = (f: SummaryFiling | undefined) => {
    if (!f) return null;
    const matched = f.holdings.filter(h => h.cusip !== MISCELLANEOUS_CUSIP && !isNonCommon13f(h)
      && (security.tickers.includes(canonicalTicker(h.ticker) ?? "") || knownCusips.has(h.cusip)));
    if (!matched.length && f.commonHoldingsComplete !== true && f.holdings.some(h => h.cusip === MISCELLANEOUS_CUSIP)) return null;
    if (!matched.length && !knownCusips.size && f.holdings.some(h => !isNonCommon13f(h) && !canonicalTicker(h.ticker))) return null;
    return {
      shares: matched.reduce((n, h) => n + h.shares, 0),
      value: matched.reduce((n, h) => n + h.marketValue, 0),
    };
  };
  const sortedPrices = [...prices].sort((a, b) => a.date.localeCompare(b.date));
  return [...latest.values()].sort((a, b) => b.reportDate.localeCompare(a.reportDate)).map(f => {
    const previousDate = precedingQuarter(f.reportDate);
    const start = new Date(`${previousDate}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() + 1);
    const startDate = start.toISOString().slice(0, 10);
    const current = snapshot(f), prior = snapshot(latest.get(previousDate));
    const sharesChange = current && prior ? current.shares - prior.shares : null;
    const activity: ThirteenFFundTickerQuarter["activity"] = current?.shares === 0 && !prior ? "not-held"
      : sharesChange === null ? "unavailable"
      : sharesChange > 0 ? (prior!.shares > 0 ? "increase" : "buy")
      : sharesChange < 0 ? (current!.shares > 0 ? "decrease" : "sell")
      : current!.shares > 0 ? "unchanged" : "not-held";
    const quotes = sortedPrices.filter(p => p.date >= startDate && p.date <= f.reportDate);
    const highs = quotes.map(p => p.high).filter(finite), lows = quotes.map(p => p.low).filter(finite);
    const closes = sortedPrices.filter(p => finite(p.close));
    const quarterCloses = quotes.filter(p => finite(p.close));
    const before = closes.filter(p => p.date <= previousDate).at(-1);
    const first = quarterCloses[0];
    const end = quarterCloses.at(-1);
    const near = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86400000 <= 7;
    const completeRange = quotes.length > 0 && near(quotes[0]!.date, startDate) && near(f.reportDate, quotes.at(-1)!.date);
    const isDebutQuarter =
      !completeRange &&
      quotes.length >= 2 &&
      sortedPrices.length > 0 &&
      quotes[0]!.date === sortedPrices[0]!.date &&
      near(f.reportDate, quotes.at(-1)!.date);
    const hasUsableRange = completeRange || isDebutQuarter;
    const fullQuarterChange =
      before && end && before.close! > 0 && near(previousDate, before.date) && near(f.reportDate, end.date)
        ? (end.close! / before.close! - 1) * 100
        : null;
    const debutQuarterChange =
      fullQuarterChange === null && isDebutQuarter && first && end && first.close! > 0
        ? (end.close! / first.close! - 1) * 100
        : null;
    return {
      quarter: `Q${Math.ceil(Number(f.reportDate.slice(5, 7)) / 3)} ${f.reportDate.slice(0, 4)}`,
      reportDate: f.reportDate, filingDate: f.filingDate,
      shares: current?.shares ?? null,
      sharesChange,
      sharesChangePct: sharesChange !== null && prior && prior.shares > 0 ? sharesChange / prior.shares * 100 : null,
      marketValue: current?.value ?? null,
      allocationPct: current && f.totalValue > 0 ? current.value / f.totalValue * 100 : null,
      activity,
      low: hasUsableRange && lows.length ? Math.min(...lows) : null,
      high: hasUsableRange && highs.length ? Math.max(...highs) : null,
      priceChangePct: fullQuarterChange ?? debutQuarterChange,
    };
  });
}
