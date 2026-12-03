import { Router, type Request, type Response } from "express";
import { eq, desc, exists, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import YahooFinance from "yahoo-finance2";
import { get13fSummary, get13fTickerOwnership } from "../lib/thirteen-f-summary-service";
import { canonicalTicker } from "../lib/thirteen-f-summary-engine";
import { getFundTickerHistory } from "../lib/thirteen-f-history-service";
import { Get13fFundTickerHistoryParams, Get13fFundTickerHistoryResponse } from "@workspace/api-zod";
import { project13fHoldings } from "../lib/cusip-resolution-policy";
import { loadTickerMappings } from "../lib/cusip-ticker-store";
import { Get13fSummaryResponse, Get13fTickerOwnershipParams, Get13fTickerOwnershipResponse } from "@workspace/api-zod";
import { MISCELLANEOUS_CUSIP, EXTENDED_HISTORY_FUND_CIKS, tenYearReportCutoff } from "../lib/thirteen-f-retention";
import {
  hedgeFundsTable,
  sec13fFilingsTable,
  sec13fHoldingsTable,
} from "@workspace/db";

const router = Router();

router.get("/13f/funds/:cik/tickers/:ticker/history", async (req, res): Promise<void> => {
  const params = Get13fFundTickerHistoryParams.safeParse(req.params);
  const ticker = params.success ? canonicalTicker(params.data.ticker) : null;
  if (!params.success || !ticker || !/^[A-Z0-9^][A-Z0-9.^=_-]{0,31}$/.test(ticker)) {
    res.status(400).json({ error: "Enter a valid fund and ticker." });
    return;
  }
  try {
    const data = await getFundTickerHistory(params.data.cik, ticker);
    if (!data) { res.status(404).json({ error: "Fund not found" }); return; }
    res.json(Get13fFundTickerHistoryResponse.parse(data));
  } catch (err) {
    req.log.error({ err, ticker }, "Failed to load fund ticker history");
    res.status(500).json({ error: "Failed to load fund ticker history" });
  }
});

router.get("/13f/tickers/:ticker", async (req, res): Promise<void> => {
  const params = Get13fTickerOwnershipParams.safeParse(req.params);
  const ticker = params.success ? canonicalTicker(params.data.ticker) : null;
  if (!ticker || !/^[A-Z0-9^][A-Z0-9.^=_-]{0,31}$/.test(ticker)) {
    res.status(400).json({ error: "Enter a valid ticker symbol." });
    return;
  }
  try {
    res.json(Get13fTickerOwnershipResponse.parse(await get13fTickerOwnership(ticker)));
  } catch (err) {
    req.log.error({ err, ticker }, "Failed to load latest-quarter ticker ownership");
    res.status(500).json({ error: "Failed to load ticker ownership" });
  }
});

router.get("/13f/summary", async (req, res): Promise<void> => {
  try {
    res.json(Get13fSummaryResponse.parse(await get13fSummary()));
  } catch (err) {
    req.log.error({ err }, "Failed to calculate latest-quarter 13F summary");
    res.status(500).json({ error: "Failed to calculate summary" });
  }
});

// ─── GET /13f/funds ───────────────────────────────────────────────────────────

router.get("/13f/funds", async (req: Request, res: Response) => {
  try {
    const funds = await db
      .select({
        cik: hedgeFundsTable.cik,
        name: hedgeFundsTable.name,
        slug: hedgeFundsTable.slug,
        proprietor: hedgeFundsTable.proprietor,
        // A late amendment to an older quarter must not replace the newest
        // report period. Include recorded filings even while holdings sync.
        latestReportedQuarter: sql<string | null>`(
          SELECT f.period_label FROM sec_13f_filings f
          WHERE f.fund_cik = ${hedgeFundsTable.cik}
          ORDER BY f.report_date DESC, f.filing_date DESC
          LIMIT 1
        )`,
      })
      .from(hedgeFundsTable)
      .orderBy(hedgeFundsTable.name);
    return res.json({ funds });
  } catch (err) {
    req.log.error({ err }, "Failed to list 13F funds");
    return res.status(500).json({ error: "Failed to list funds", message: String(err) });
  }
});

// ─── GET /13f/funds/:cik/quarters ────────────────────────────────────────────

router.get("/13f/funds/:cik/quarters", async (req: Request, res: Response) => {
  const cik = req.params["cik"] as string;
  try {
    // Only return quarters that have at least one holding already loaded.
    // Stub filings are inserted before holdings are fetched, so filtering here
    // prevents the race condition where an empty prior quarter shows all
    // current-quarter positions as "new" during initial seeding.
    const filings = await db
      .select({
        periodLabel: sec13fFilingsTable.periodLabel,
        reportDate: sec13fFilingsTable.reportDate,
      })
      .from(sec13fFilingsTable)
      .where(
        sql`${sec13fFilingsTable.fundCik} = ${cik} AND EXISTS (
          SELECT 1 FROM sec_13f_holdings h WHERE h.filing_id = ${sec13fFilingsTable.id}
        )`
      )
      .orderBy(desc(sec13fFilingsTable.reportDate), desc(sec13fFilingsTable.filingDate));
    const quarters = [...new Set(filings
      .filter(f => !EXTENDED_HISTORY_FUND_CIKS.has(cik) || f.reportDate >= tenYearReportCutoff())
      .map(f => f.periodLabel))];

    // If no populated filings yet, check whether the fund is registered at all.
    // When it is, the seed is still running — tell the client to poll.
    if (filings.length === 0) {
      const [fund] = await db
        .select({ cik: hedgeFundsTable.cik })
        .from(hedgeFundsTable)
        .where(eq(hedgeFundsTable.cik, cik))
        .limit(1);
      if (fund) {
        return res.json({ cik, quarters: [], seedingInProgress: true });
      }
    }

    return res.json({
      cik,
      quarters,
      seedingInProgress: false,
    });
  } catch (err) {
    req.log.error({ err, cik }, "Failed to list 13F quarters");
    return res.status(500).json({ error: "Failed to list quarters", message: String(err) });
  }
});

// ─── GET /13f/funds/:cik/holdings ────────────────────────────────────────────
// Query params: currentQ (e.g. "Q1 2026"), priorQ (e.g. "Q4 2025")
// Defaults to the two most recent available quarters.

router.get("/13f/funds/:cik/holdings", async (req: Request, res: Response) => {
  const cik = req.params["cik"] as string;
  let { currentQ, priorQ } = req.query as { currentQ?: string; priorQ?: string };

  try {
    // Get fund info
    const [fund] = await db
      .select()
      .from(hedgeFundsTable)
      .where(eq(hedgeFundsTable.cik, cik))
      .limit(1);

    if (!fund) {
      return res.status(404).json({ error: "Fund not found", message: `No fund with CIK ${cik}` });
    }

    // Get all filings that have holdings (skip empty stubs still being seeded)
    const populatedFilings = await db
      .select()
      .from(sec13fFilingsTable)
      .where(
        sql`${sec13fFilingsTable.fundCik} = ${cik} AND EXISTS (
          SELECT 1 FROM sec_13f_holdings h WHERE h.filing_id = ${sec13fFilingsTable.id}
        )`
      )
      .orderBy(desc(sec13fFilingsTable.reportDate), desc(sec13fFilingsTable.filingDate));
    const limited = EXTENDED_HISTORY_FUND_CIKS.has(cik);
    const seen = new Set<string>();
    const allFilings = populatedFilings.filter(f => {
      if ((limited && f.reportDate < tenYearReportCutoff()) || seen.has(f.periodLabel)) return false;
      seen.add(f.periodLabel);
      return true;
    });

    // If no filings yet, return seeding-in-progress response
    if (allFilings.length === 0) {
      return res.json({
        fundName: fund.name,
        proprietor: fund.proprietor ?? null,
        cik,
        currentQ: currentQ ?? null,
        priorQ: priorQ ?? null,
        currentTotalValue: 0,
        priorTotalValue: null,
        seedingInProgress: true,
        holdings: [],
      });
    }

    // Resolve which quarters to compare
    if (!currentQ) {
      currentQ = allFilings[0]!.periodLabel;
    }
    if (!priorQ) {
      const currentIdx = allFilings.findIndex((f) => f.periodLabel === currentQ);
      priorQ = currentIdx >= 0 && currentIdx + 1 < allFilings.length
        ? allFilings[currentIdx + 1]!.periodLabel
        : undefined;
    }

    // Look up filing records
    const currentFiling = allFilings.find((f) => f.periodLabel === currentQ);
    const priorFiling   = priorQ ? allFilings.find((f) => f.periodLabel === priorQ) : undefined;

    if (!currentFiling) {
      return res.status(404).json({
        error: "Quarter not found",
        message: `No filing for quarter "${currentQ}"`,
      });
    }

    // Fetch holdings for both quarters
    const currentStored = await db
      .select()
      .from(sec13fHoldingsTable)
      .where(eq(sec13fHoldingsTable.filingId, currentFiling.id));

    const priorStored = priorFiling
      ? await db
          .select()
          .from(sec13fHoldingsTable)
          .where(eq(sec13fHoldingsTable.filingId, priorFiling.id))
      : [];

    const mappings = await loadTickerMappings([...currentStored, ...priorStored].map(h => h.cusip));
    const currentHoldings = project13fHoldings(currentStored, mappings, true);
    const priorHoldingsRaw = project13fHoldings(priorStored, mappings, true);
    // Build lookup maps keyed by CUSIP (stable across quarters, unlike name strings)
    const currentByCusip = new Map(currentHoldings.map((h) => [h.cusip, h]));
    const priorByCusip   = new Map(priorHoldingsRaw.map((h) => [h.cusip, h]));

    // Name normaliser — strips legal suffixes and share-class markers so that
    // e.g. "ALPHABET INC" (CL A) and "ALPHABET INC" (CL C) map to "ALPHABET"
    function normalizeName(name: string): string {
      return name
        .toUpperCase()
        .replace(/ \(CUSIP:[A-Z0-9]+\)$/, "")
        .replace(/\b(CORPORATION|INCORPORATED)\b/g, "")
        .replace(/\b(INC|CORP|LTD|CO|PLC|LLC|LP|NV|AG|SA|SCA)\b\.?/g, "")
        .replace(/\b(CLASS|CL)\s+[A-C]\b/g, "")
        .replace(/\b(NEW|OLD|HOLDINGS|HLDGS|GROUP|SWITZ|DEL)\b/g, "")
        .replace(/[^A-Z0-9\s]/g, "")
        .replace(/\s+/g, " ")
        .trim();
    }

    // Build normalised-name maps for holdings that have no CUSIP match in the other quarter
    const priorUnmatched   = priorHoldingsRaw.filter((h) => !currentByCusip.has(h.cusip));
    const currentUnmatched = currentHoldings.filter((h) => !priorByCusip.has(h.cusip));
    const priorByNormName   = new Map(priorUnmatched.map((h) => [normalizeName(h.name), h]));
    const currentByNormName = new Map(currentUnmatched.map((h) => [normalizeName(h.name), h]));

    // Known CUSIP succession chains from corporate reorganisations / rebrands.
    // Each entry maps an OLD cusip → its direct SUCCESSOR cusip.
    // The chain is walked, so multi-hop transitions are resolved automatically.
    const CUSIP_SUCCESSOR: Record<string, string> = {
      "531229409": "531229722", // Liberty Media Corp Delaware → Liberty Media Corp Del (new series, Q2→Q3 2023)
      "531229722": "530909100", // Liberty Media Corp Del → Liberty Live Holdings (Q3→Q4 2025)
    };
    const CUSIP_PREDECESSOR: Record<string, string> = Object.fromEntries(
      Object.entries(CUSIP_SUCCESSOR).map(([old, succ]) => [succ, old]),
    );

    // Walk the successor chain from `cusip` until we find one that exists in `map`, or exhaust.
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

    // CUSIPs consumed via fallback matching (skip in main loop to avoid duplicates)
    const priorConsumed   = new Set<string>();
    const currentConsumed = new Set<string>();

    // Pairs resolved by any fallback: [currentCusip, priorCusip]
    const namePairs: Array<[string | null, string | null]> = [];

    // Pass 1 — CUSIP succession chain (explicit corporate-action knowledge, highest priority)
    // Catches rebrands like Liberty Media Corp Del → Liberty Live Holdings
    for (const curr of currentUnmatched) {
      if (currentConsumed.has(curr.cusip)) continue;
      const predCusip = walkChain(curr.cusip, priorByCusip, "predecessor");
      if (predCusip && !priorConsumed.has(predCusip)) {
        namePairs.push([curr.cusip, predCusip]);
        priorConsumed.add(predCusip);
        currentConsumed.add(curr.cusip);
      }
    }
    for (const prior of priorUnmatched) {
      if (priorConsumed.has(prior.cusip)) continue;
      const succCusip = walkChain(prior.cusip, currentByCusip, "successor");
      if (succCusip && !currentConsumed.has(succCusip)) {
        namePairs.push([succCusip, prior.cusip]);
        priorConsumed.add(prior.cusip);
        currentConsumed.add(succCusip);
      }
    }

    // Pass 2 — name normalisation (catches share-class switches like Alphabet CL A → CL C)
    for (const curr of currentUnmatched) {
      if (currentConsumed.has(curr.cusip)) continue;
      const normKey = normalizeName(curr.name);
      const matched = priorByNormName.get(normKey);
      if (matched && !priorConsumed.has(matched.cusip)) {
        namePairs.push([curr.cusip, matched.cusip]);
        priorConsumed.add(matched.cusip);
        currentConsumed.add(curr.cusip);
      }
    }

    // Full outer join: union of CUSIPs from both quarters, minus those handled via fallback pairs
    const allCusips = new Set([...currentByCusip.keys(), ...priorByCusip.keys()]);
    for (const [cc, pc] of namePairs) {
      if (cc) allCusips.delete(cc);
      if (pc) allCusips.delete(pc);
    }

    // Total values — stored as actual dollars from the XML <value> field
    const currentTotalValue = currentFiling.totalValueThousands ?? 0;
    const priorTotalValue = priorFiling
      ? (priorFiling.totalValueThousands ?? 0)
      : null;

    // Helper to build one row from a (current, prior) holding pair
    function buildRow(curr: typeof currentHoldings[0] | null, prior: typeof priorHoldingsRaw[0] | null) {
      const name   = curr?.name   ?? prior?.name   ?? "";
      const ticker = curr?.ticker ?? prior?.ticker ?? null;
      const cusip  = curr?.cusip  ?? prior?.cusip  ?? "";

      const currentMv     = curr ? curr.marketValueThousands : null;
      const currentShares = curr ? curr.shares : null;
      const currentPct    = curr && currentTotalValue > 0
        ? (curr.marketValueThousands / currentTotalValue) * 100 : null;

      const priorMv     = prior ? prior.marketValueThousands : null;
      const priorShares = prior ? prior.shares : null;
      const priorPct    = prior && priorTotalValue
        ? (prior.marketValueThousands / priorTotalValue) * 100 : null;

      let pctChangeShares: number | null = null;
      let colorClass = "";
      const isMiscellaneous = cusip === MISCELLANEOUS_CUSIP;
      const currentIncomplete = currentStored.some(h => h.cusip === MISCELLANEOUS_CUSIP);
      const priorIncomplete = priorStored.some(h => h.cusip === MISCELLANEOUS_CUSIP);
      const comparisonUnavailable = !isMiscellaneous && (!priorFiling
        || (!!curr && !prior && priorIncomplete) || (!curr && !!prior && currentIncomplete));

      if (!curr) {
        colorClass = "decrease";
        pctChangeShares = -100;
      } else if (!prior) {
        colorClass = "new";
      } else if (priorShares === 0) {
        colorClass = "increase";
        pctChangeShares = 100;
      } else if (priorShares !== null) {
        pctChangeShares = (((currentShares ?? 0) - priorShares) / priorShares) * 100;
        if (pctChangeShares > 0) colorClass = "increase";
        else if (pctChangeShares < 0) colorClass = "decrease";
        else colorClass = "";
      }

      return {
        name, ticker, cusip,
        isMiscellaneous,
        comparisonUnavailable,
        currentMarketValue: currentMv,
        currentShares: isMiscellaneous ? null : currentShares,
        currentPctAllocation: currentPct,
        priorMarketValue: priorMv,
        priorShares: isMiscellaneous ? null : priorShares,
        priorPctAllocation: priorPct,
        pctChangeShares: isMiscellaneous || comparisonUnavailable ? null : pctChangeShares,
        colorClass: isMiscellaneous || comparisonUnavailable ? "" : colorClass,
      };
    }

    // Build comparison rows — CUSIP-matched positions
    const rows = [...allCusips].map((cusip) => {
      const curr  = currentByCusip.get(cusip) ?? null;
      const prior = priorByCusip.get(cusip)   ?? null;
      return buildRow(curr, prior);
    });

    // Add name-fallback pairs (e.g. Alphabet Class A → Class C share-class switches)
    for (const [currentCusip, priorCusip] of namePairs) {
      const curr  = currentCusip ? (currentByCusip.get(currentCusip) ?? null) : null;
      const prior = priorCusip  ? (priorByCusip.get(priorCusip)     ?? null) : null;
      rows.push(buildRow(curr, prior));
    }

    // Sort: active positions by current market value desc; exited positions at bottom by prior value desc
    rows.sort((a, b) => {
      if (a.isMiscellaneous !== b.isMiscellaneous) return a.isMiscellaneous ? 1 : -1;
      if (a.currentMarketValue !== null && b.currentMarketValue !== null)
        return b.currentMarketValue - a.currentMarketValue;
      if (a.currentMarketValue !== null) return -1;
      if (b.currentMarketValue !== null) return 1;
      return (b.priorMarketValue ?? 0) - (a.priorMarketValue ?? 0);
    });

    return res.json({
      fundName: fund.name,
      proprietor: fund.proprietor ?? null,
      cik,
      currentQ,
      priorQ: priorQ ?? null,
      currentTotalValue,
      priorTotalValue,
      seedingInProgress: false,
      // Legacy aggregates have no recoverable constituents until re-import;
      // never mislabel those old common-share tails as non-common securities.
      holdingsLimited: currentFiling.holdingsVersion < 1 || (!!priorFiling && priorFiling.holdingsVersion < 1),
      holdings: rows,
    });
  } catch (err) {
    req.log.error({ err, cik }, "Failed to get 13F holdings");
    return res.status(500).json({ error: "Failed to get holdings", message: String(err) });
  }
});

// ─── GET /13f/price-info ─────────────────────────────────────────────────────
// Query params: ticker (required), quarter (required, e.g. "Q1 2026")
// Returns current market price + quarterly high/low sourced from Yahoo Finance.
// Results are in-memory cached to avoid hammering the upstream API.

const _yf = new YahooFinance();

const _priceCache = new Map<string, { price: number | null; currency: string; expires: number }>();
const _ohlcCache  = new Map<string, { high: number | null; low: number | null; expires: number }>();

router.get("/13f/price-info", async (req: Request, res: Response) => {
  const { ticker, quarter } = req.query as { ticker?: string; quarter?: string };

  if (!ticker || !quarter) {
    return res.status(400).json({ error: "Missing required params: ticker and quarter" });
  }

  const m = quarter.match(/^Q([1-4])\s+(\d{4})$/);
  if (!m) {
    return res.status(400).json({ error: "Invalid quarter format. Expected e.g. 'Q1 2026'" });
  }

  const qNum = parseInt(m[1]!, 10);
  const year = parseInt(m[2]!, 10);
  const startMonth = (qNum - 1) * 3; // 0-indexed
  const periodStart = new Date(Date.UTC(year, startMonth, 1));
  const periodEnd   = new Date(Date.UTC(year, startMonth + 3, 0)); // last calendar day of quarter
  const today       = new Date();
  const effectiveEnd = periodEnd > today ? today : periodEnd;

  // ── Current price (5 min cache) ────────────────────────────────────────────
  let currentPrice: number | null = null;
  let currency = "USD";

  const cachedP = _priceCache.get(ticker);
  if (cachedP && cachedP.expires > Date.now()) {
    currentPrice = cachedP.price;
    currency     = cachedP.currency;
  } else {
    try {
      // modules cast `as any` — memory note: quoteSummary's union type is strict
      const summary = await _yf.quoteSummary(ticker, { modules: ["price"] as any });
      currentPrice = summary.price?.regularMarketPrice ?? null;
      currency     = summary.price?.currency ?? "USD";
      _priceCache.set(ticker, { price: currentPrice, currency, expires: Date.now() + 5 * 60 * 1000 });
    } catch (err) {
      req.log.warn({ err, ticker }, "Failed to fetch current price");
    }
  }

  // ── Quarterly OHLC (1 h cache for finalised quarters, 5 min for current) ──
  const ohlcKey   = `${ticker}|${quarter}`;
  const finalised = periodEnd < today;
  const ohlcTtl   = finalised ? 60 * 60 * 1000 : 5 * 60 * 1000;

  let quarterHigh: number | null = null;
  let quarterLow: number | null  = null;

  const cachedO = _ohlcCache.get(ohlcKey);
  if (cachedO && cachedO.expires > Date.now()) {
    quarterHigh = cachedO.high;
    quarterLow  = cachedO.low;
  } else {
    try {
      const chart = await _yf.chart(ticker, {
        period1: periodStart,
        period2: effectiveEnd,
        interval: "1d",
      });
      const quotes = chart.quotes ?? [];
      const highs  = quotes.map((q) => q.high).filter((h): h is number => h != null);
      const lows   = quotes.map((q) => q.low).filter((l): l is number => l != null);
      quarterHigh  = highs.length > 0 ? Math.max(...highs) : null;
      quarterLow   = lows.length  > 0 ? Math.min(...lows)  : null;
      _ohlcCache.set(ohlcKey, { high: quarterHigh, low: quarterLow, expires: Date.now() + ohlcTtl });
    } catch (err) {
      req.log.warn({ err, ticker, quarter }, "Failed to fetch quarterly OHLC");
    }
  }

  return res.json({ ticker, quarter, currentPrice, quarterHigh, quarterLow, currency });
});

export default router;
