import { db, hedgeFundsTable, sec13fFilingsTable, sec13fHoldingsTable } from "@workspace/db";
import { and, desc, eq, exists, inArray } from "drizzle-orm";
import YahooFinance from "yahoo-finance2";
import type { ThirteenFFundTickerHistory } from "@workspace/api-zod";
import type { SummaryFiling } from "./thirteen-f-summary-engine";
import { precedingQuarter } from "./thirteen-f-summary-engine";
import { loadTickerMappings } from "./cusip-ticker-store";
import { resolved13fTicker } from "./cusip-resolution-policy";
import { buildFundTickerHistory, fundHistorySecurity, type HistoryPrice } from "./thirteen-f-history-engine";
import { logger } from "./logger";

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });
const chartCache = new Map<string, { at: number; prices: HistoryPrice[]; currency: string | null }>();

async function loadPrices(ticker: string, start: string) {
  const key = `${ticker}:${start}`;
  const cached = chartCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached;
  const period1 = new Date(`${start}T00:00:00Z`);
  period1.setUTCDate(period1.getUTCDate() - 10);
  const chart = await yf.chart(ticker, { period1, interval: "1d" });
  const prices = chart.quotes.map(q => ({
    date: q.date.toISOString().slice(0, 10),
    high: q.high ?? null, low: q.low ?? null, close: q.close ?? null,
  }));
  const result = { at: Date.now(), prices, currency: chart.meta.currency ?? null };
  if (chartCache.size >= 100) chartCache.delete(chartCache.keys().next().value!);
  chartCache.set(key, result);
  return result;
}

export async function getFundTickerHistory(cik: string, ticker: string): Promise<ThirteenFFundTickerHistory | null> {
  const snapshot = await db.transaction(async tx => {
    const [fund] = await tx.select().from(hedgeFundsTable).where(eq(hedgeFundsTable.cik, cik)).limit(1);
    if (!fund) return null;
    const records = await tx.select().from(sec13fFilingsTable).where(and(
      eq(sec13fFilingsTable.fundCik, cik),
      exists(tx.select({ id: sec13fHoldingsTable.id }).from(sec13fHoldingsTable)
        .where(eq(sec13fHoldingsTable.filingId, sec13fFilingsTable.id))),
    )).orderBy(desc(sec13fFilingsTable.reportDate), desc(sec13fFilingsTable.filingDate), desc(sec13fFilingsTable.id));
    const seen = new Set<string>();
    const filings = records.filter(f => {
      if (seen.has(f.reportDate)) return false;
      seen.add(f.reportDate); return true;
    });
    if (!filings.length) return { fund, filings: [] as SummaryFiling[] };
    const holdings = await tx.select().from(sec13fHoldingsTable)
      .where(inArray(sec13fHoldingsTable.filingId, filings.map(f => f.id)));
    const mappings = await loadTickerMappings(holdings.map(h => h.cusip), tx);
    const grouped = new Map<number, typeof holdings>();
    for (const h of holdings) {
      const rows = grouped.get(h.filingId) ?? [];
      rows.push(h); grouped.set(h.filingId, rows);
    }
    return { fund, filings: filings.map(f => ({
      id: f.id, fundCik: cik, reportDate: f.reportDate, filingDate: f.filingDate,
      totalValue: f.totalValueThousands * 1000,
      commonHoldingsComplete: f.holdingsVersion >= 1,
      // Preserve exact constituents: an unrelated unresolved security is not
      // evidence that the requested ticker might be hidden in Miscellaneous.
      holdings: (grouped.get(f.id) ?? []).map(h => ({
        name: h.name, ticker: resolved13fTicker(h.cusip, h.ticker, mappings, h.name),
        cusip: h.cusip, shares: h.shares, marketValue: h.marketValueThousands * 1000,
      })),
    })) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  if (!snapshot) return null;
  const { fund, filings } = snapshot;
  const warnings: string[] = [];
  const security = fundHistorySecurity(ticker);
  if (security.tickers.includes("GOOG") && security.tickers.includes("GOOGL")) {
    warnings.push(`Position totals combine Alphabet Class A (GOOGL) and Class C (GOOG). Current price, quarterly highs/lows and price returns use ${ticker} only.`);
  } else if (security.tickers.includes("SUNB") && security.tickers.includes("ASHTF")) {
    warnings.push(`Position history links Ashtead Group plc (ASHTF) and Sunbelt Rentals Holdings, Inc. (SUNB) across the March 2026 rename and NYSE primary listing.`);
  }
  const firstDate = filings.at(-1)?.reportDate;
  const [history, quote] = await Promise.allSettled([
    firstDate ? loadPrices(ticker, precedingQuarter(firstDate)) : Promise.resolve({ prices: [] as HistoryPrice[], currency: null }),
    yf.quote(ticker),
  ]);
  if (history.status === "rejected") {
    warnings.push("Historical prices are unavailable. Reported position history is still shown.");
    logger.warn({ err: history.reason, ticker }, "Fund ticker historical prices unavailable");
  }
  if (quote.status === "rejected" || quote.value?.regularMarketPrice == null) {
    warnings.push("Current price is unavailable.");
  }
  const prices = history.status === "fulfilled" ? history.value.prices : [];
  const quarters = buildFundTickerHistory(filings, ticker, prices);
  const firstPriceDate = [...prices].sort((a, b) => a.date.localeCompare(b.date))[0]?.date;
  if (firstPriceDate) {
    const debutQuarter = quarters.find(q => {
      const start = new Date(`${precedingQuarter(q.reportDate)}T00:00:00Z`);
      start.setUTCDate(start.getUTCDate() + 1);
      const startDate = start.toISOString().slice(0, 10);
      return firstPriceDate > startDate && firstPriceDate <= q.reportDate && (Date.parse(firstPriceDate) - Date.parse(startDate)) / 86400000 > 7 && q.low !== null;
    });
    if (debutQuarter) {
      warnings.push(`${debutQuarter.quarter} price range and change reflect available trading from ${firstPriceDate} (first trading day under ${ticker}) through ${debutQuarter.reportDate}.`);
    }
  }
  if (quarters.some(q => q.high === null || q.low === null)) warnings.push("Some quarters have incomplete price coverage; their price range is not shown.");
  return {
    cik, fundName: fund.name, ticker,
    currentPrice: quote.status === "fulfilled" ? quote.value?.regularMarketPrice ?? null : null,
    currency: (quote.status === "fulfilled" ? quote.value?.currency : null)
      ?? (history.status === "fulfilled" ? history.value.currency : null),
    warnings, quarters,
  };
}
