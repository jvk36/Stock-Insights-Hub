---
name: Yahoo Finance module quirks
description: Field name gotchas, unit conventions, and data availability for yahoo-finance2 v3 in this project
---

## Unit conventions
- `financialData.debtToEquity` — returned as percentage (e.g. 163 = 1.63x D/E). Always divide by 100.
- `financialData.returnOnEquity`, `.grossMargins`, `.operatingMargins`, `.earningsGrowth` — returned as decimals (0.15 = 15%). Multiply by 100.
- `defaultKeyStatistics.shortPercentOfFloat` — decimal (0.05 = 5%). Multiply by 100.
- `defaultKeyStatistics.SandP52WeekChange`, `.fiftyTwoWeekChange` — decimal. Multiply by 100. Note: `.fiftyTwoWeekChange` can be null/missing in some calls; compute 52w return from chart data instead (index ~252 from end of a 380-day daily chart).
- `summaryDetail.dividendYield`, `.payoutRatio` — decimal. Multiply by 100.
- `summaryDetail.fiveYearAvgDividendYield` — already a percentage (e.g. 0.5 for 0.5%). No multiplication.
- Options chain `.impliedVolatility` — decimal (0.25 = 25%). Multiply by 100. Filter out values > 5.0 as bad data.

## ADR financial values use reporting currency
Yahoo ADR prices and market caps are usually USD, but `financialData.freeCashflow`, `totalDebt`, `totalCash`, and enterprise value can be in `financialData.financialCurrency`.

**Why:** Treating WIT's INR financial values as dollars inflated FCF and net debt by roughly the USD/INR exchange-rate inverse and broke DCF and FCF-yield calculations.

**How to apply:** Convert aggregate statement and enterprise-value fields with the live `[CCY]USD=X` rate before combining them with USD ADR price/market cap. Also convert `fundamentalsTimeSeries` EPS because it uses statement currency. Do not convert shares, ratios, ADR price, or quote-summary ADR EPS/dividend fields, which are listing-denominated. Cache FX rates, retain last good rates on failure, and return unavailable rather than relabeling local values as USD.

## Field availability
- `fundamentalsTimeSeries` trailing records can use valid `periodType: "TTM"` that the v3 schema rejects. With `validateResult: false`, dates can remain Unix seconds while quarterly dates are Date objects.

**Why:** The stale period-type enum rejected otherwise valid trailing EBIT records across the S&P 500.

**How to apply:** For trailing requests, validate consumed numeric fields locally and normalize both Unix-second and Date dates to UTC accounting dates. Never shift a midnight accounting date into the preceding New York calendar day.

- `incomeStatementHistory` module: has `totalRevenue`, `netIncome`, `grossProfit` but NOT `dilutedEps`. Do not use for EPS growth calculation.
- `earnings` module via quoteSummary: `earningsChart.yearly` and `financialsChart.yearly` are often null/unavailable for specific stocks. Use as best-effort only; handle null gracefully.
- For RSI(14): fetch 60-day daily chart with `period1: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)`. Need 15+ closes. Store as `calculateRSI14(closes)`.
- For 3M/1M returns: use a 380-day daily chart, then index from end (idx1m = length-22, idx3m = length-64, idx52w = length-253).
- Daily chart `close` is already split-adjusted but not dividend-adjusted; `adjclose` also includes dividends. Use `close` for historical cash-to-share conversions, without applying split factors again.

## Module `as any` cast
When passing a custom modules array to `quoteSummary`, use `modules: [...] as any` to avoid TypeScript errors about the modules union type. Non-standard modules (like `incomeStatementHistory`, `earnings`) must be cast `as unknown as { ... }` on the result to access their fields.

## suppressNotices — instance config only
`suppressNotices` (e.g. `["yahooSurvey","ripHistorical"]`) is a **YahooFinance constructor/instance option**, NOT a per-call option. Passing it to `quoteSummary({...})` throws `InvalidOptionsError: additionalProperties`. Set it on the instance: `new YahooFinance({ suppressNotices: [...] })` or accept the console noise.

## Dividend data — summaryDetail is unreliable for small-yield stocks
`summaryDetail.dividendYield` and `.payoutRatio` are frequently null for stocks with small dividends (e.g. AAPL). Also null: `.trailingAnnualDividendYield`. `summaryDetail.dividendRate` is also sometimes absent even when dividendYield is present.

**dividendYield fallback chain** (decimal → multiply ×100 for %):
1. `summaryDetail.dividendYield` (> 0 guard)
2. `summaryDetail.trailingAnnualDividendYield` (> 0 guard)
3. `summaryDetail.dividendRate / price.regularMarketPrice` (> 0 guards on both)

**payoutRatio fallback chain**:
1. `summaryDetail.payoutRatio` (decimal, × 100; > 0 guard)
2. `annualDivPerShare / trailingEps × 100` where:
   - `annualDivPerShare` = `dividendRate` if present, else back-compute `(dividendYield% / 100) × mktPrice`
   - `trailingEps` = `defaultKeyStatistics.trailingEps` if > 0, else `mktPrice / summaryDetail.trailingPE`
**Why back-compute annualDivPerShare**: `dividendRate` is often absent when `dividendYield` is present.

`fiveYearAvgDividendYield` in summaryDetail is a percentage (e.g. 2.77 = 2.77%), not decimal. Returns null for stocks without 5yr dividend history — accept this as N/A.

## earningsTrend — reliable forward growth estimates
`earningsTrend.trend` periods: "0q", "+1q", "0y", "+1y". No "+5y" period (despite type definition allowing it). Use `"+1y"` for forward EPS and revenue growth estimates. `earningsGrowth` in `financialData` is YoY trailing (also decimal). EPS growth formula: `trend.find(t => t.period === "+1y").growth * 100`.

## incomeStatementHistory deprecated since Nov 2024
Yahoo Finance's quoteSummary `incomeStatementHistory` returns almost no data since Nov 2024. Server logs show: "Use `fundamentalsTimeSeries` instead." `dilutedEps` field does NOT exist in incomeStatementHistory anyway — only `totalRevenue`, `netIncome`, etc.

## search() — validateResult: false required for EQUITY results
Yahoo Finance v3.14.0 has a stale schema that rejects `typeDisp: 'Equity'` (expects lowercase `'equity'`). Calling `yf.search(name, opts)` for equity lookups throws `FailedValidationError`. Fix: pass `{ validateResult: false }` as the **third** argument: `yf.search(name, { quotesCount: 10 }, { validateResult: false })`. The data is correct; only the schema check is wrong.

## secFilings — valid SEC forms can fail the library's enum

Retrieve optional filing links separately from core leadership data; bypass the stale enum only for that filing-link request and validate the URL shapes consumed.

**Why:** Yahoo Finance v3.14.0 rejects legitimate forms including S-1/A, S-1MEF and DRSLTR. Bundling secFilings with leadership modules caused the entire Board & Leadership page to fail for recent IPOs despite valid executive records.

**How to apply:** Do not globally disable Yahoo validation or swallow failures in required price/profile data. Keep optional predecessor-link failures isolated and logged.

## search() — US ticker preference heuristic
Yahoo Finance search sometimes ranks foreign listings above US tickers. Prefer in this order:
1. `quoteType === 'EQUITY'` AND `exchange` in `["NYQ","NMS","PCX","NGM","NCM","BTS","NYSEArca"]`
2. `quoteType === 'EQUITY'` AND symbol has no `.` (US tickers rarely contain dots)
3. Any equity (fallback)

## Ticker validation must not depend on Yahoo availability
Validate ticker syntax locally when saving user watchlists; do not classify a symbol as invalid because a live Yahoo request failed.

**Why:** Yahoo can return HTTP 429 or temporary schema/session failures for valid symbols. Treating those failures as validation results prevents users from saving valid tickers.

**How to apply:** Accept normalized symbols that match the supported syntax, persist them under the authenticated user, and let quote/history refreshes report temporary data unavailability separately.

## SEC 13F name normalisation before YF search
SEC 13F names use abbreviations that break Yahoo Finance search. Always normalise before searching:
- `PETE` → `Petroleum`, `FINL` → `Financial`, `HLDGS` → `Holdings`, `AMER` → `American`, `CENTY` → `Century`
- Strip trailing: `SWITZ`, `DEL`, `MTN BE`, `BE`, `NEW` (share class), single capital letter (class indicator)
- Hardcoded CUSIP overrides for truly unfixable names: `060505104` → `BAC` (missing "of"), `H1467J104` → `CB` (foreign listings rank above US for "CHUBB LTD").

## API codegen barrel
Never resolve generated schema/model export collisions by dropping previously public model exports.

**Why:** A local typecheck can pass while downstream consumers lose their established model imports.

**How to apply:** After code generation, preserve the prior import surface and run a clean library typecheck.

## api-client-react declarations rebuild after codegen
`lib/api-client-react` uses TypeScript project references (`composite: true`, `outDir: dist`). After every codegen run that adds new hooks, run `npx tsc -p lib/api-client-react/tsconfig.json` to rebuild declarations, or consuming packages will get "no exported member" errors.
