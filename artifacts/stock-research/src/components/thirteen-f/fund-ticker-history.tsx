import { AlertTriangle, ArrowLeft, Info, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { TickerOwnershipLink } from "@/components/thirteen-f/ticker-link";
import { useGet13fFundTickerHistory, getGet13fFundTickerHistoryQueryKey } from "@workspace/api-client-react";

const DASH = "\u2014";
const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

function fmtUsd(v: number | null | undefined): string {
  if (!ok(v)) return DASH;
  const a = Math.abs(v);
  if (a >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}
function fmtPrice(v: number | null | undefined, currency: string | null): string {
  if (!ok(v)) return DASH;
  if (currency) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(v);
    } catch {
      return `${v.toFixed(2)} ${currency}`;
    }
  }
  return `${v.toFixed(2)} (currency unknown)`;
}
function fmtShares(v: number | null | undefined, signed = false): string {
  if (!ok(v)) return DASH;
  const s = Math.round(v).toLocaleString();
  return signed && v > 0 ? `+${s}` : s;
}
function fmtPct(v: number | null | undefined, signed = false): string {
  if (!ok(v)) return DASH;
  return `${signed && v > 0 ? "+" : ""}${v.toFixed(2)}%`;
}
const tone = (v: number | null | undefined) => (!ok(v) || v === 0 ? "" : v > 0 ? "text-emerald-600" : "text-rose-600");

const ACTIVITY: Record<string, { text: string; cls: string; title?: string }> = {
  buy: { text: "New buy", cls: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30" },
  increase: { text: "Added", cls: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" },
  decrease: { text: "Trimmed", cls: "bg-rose-500/10 text-rose-600 border-rose-500/20" },
  sell: { text: "Sold out", cls: "bg-rose-500/15 text-rose-600 border-rose-500/30" },
  unchanged: { text: "Unchanged", cls: "bg-muted text-muted-foreground border-border" },
  "not-held": { text: "Not Held", cls: "bg-transparent text-muted-foreground border-dashed border-border" },
  unavailable: { text: DASH, cls: "bg-transparent text-muted-foreground border-border", title: "Comparable prior quarter or position data is unavailable." },
};

const th = "px-2.5 py-2 text-left text-[11px] uppercase tracking-wider font-medium text-muted-foreground whitespace-nowrap";
const td = "px-2.5 py-1.5 whitespace-nowrap";
const num = `${td} text-right font-mono tabular-nums`;

export function FundTickerHistory({ cik, ticker, onBack }: { cik: string; ticker: string; onBack: () => void }) {
  const q = useGet13fFundTickerHistory(cik, ticker, {
    query: { queryKey: getGet13fFundTickerHistoryQueryKey(cik, ticker), staleTime: 60000, refetchInterval: 60000 },
  });
  const data = q.data;
  const rows = data ? [...data.quarters].sort((a, b) => (b.reportDate ?? b.quarter).localeCompare(a.reportDate ?? a.quarter)) : [];
  const currency = data?.currency ?? null;
  const hasPositionHistory = rows.some(row => (row.shares ?? 0) > 0 || row.activity === "sell");

  return (
    <section className="w-full space-y-4" data-testid="fund-ticker-history">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            data-testid="button-back-quarterly-comparison"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-muted"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to quarterly comparison
          </button>
          <h2 className="mt-3 flex flex-wrap items-baseline gap-x-2 text-lg font-semibold">
            <TickerOwnershipLink ticker={ticker} className="font-mono text-primary hover:underline" />
            <span className="text-muted-foreground font-normal">held by</span>
            <span data-testid="text-fund-name">{data?.fundName ?? (q.isLoading ? "..." : cik)}</span>
          </h2>
          <p className="text-xs text-muted-foreground">Quarterly 13F history, newest quarter first. CIK {cik}.</p>
        </div>
        {data && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 text-right">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Current price</div>
            <div className="text-xl font-semibold font-mono tabular-nums" data-testid="text-current-price">{fmtPrice(data.currentPrice, currency)}</div>
            <div className="text-[11px] text-muted-foreground">{currency ?? "Currency not reported"}</div>
          </div>
        )}
      </div>

      {q.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
        </div>
      ) : q.isError || !data ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 flex flex-col items-start gap-3">
          <div className="flex items-center gap-2 text-destructive font-medium">
            <AlertTriangle className="h-4 w-4" /> Could not load this fund's history for {ticker}.
          </div>
          <button
            type="button"
            onClick={() => q.refetch()}
            data-testid="button-retry-history"
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm hover:bg-muted"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Retry
          </button>
        </div>
      ) : (
        <>
          {data.warnings.length > 0 && (
            <ul className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 space-y-1 text-xs text-amber-800">
              {data.warnings.map((w) => (
                <li key={w} className="flex gap-2"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />{w}</li>
              ))}
            </ul>
          )}
          {!hasPositionHistory ? (
            <div className="rounded-lg border border-dashed border-border bg-card/50 px-6 py-12 text-center text-sm text-muted-foreground" data-testid="empty-history">
              No trading history found for {ticker} in this fund's available historical 13F data.
              <p className="mt-2 text-xs">Missing filings or unresolved ticker mappings may limit the available history.</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="sticky top-0 border-b border-border bg-muted/40">
                  <tr>
                    <th className={th}>Quarter</th>
                    <th className={th}>Filed</th>
                    <th className={th}>Activity</th>
                    <th className={`${th} text-right`}>Shares</th>
                    <th className={`${th} text-right`}>Share chg</th>
                    <th className={`${th} text-right`}>Chg %</th>
                    <th className={`${th} text-right`}>Value (USD)</th>
                    <th className={`${th} text-right`}>% of port.</th>
                    <th className={`${th} text-right`}>Qtr low</th>
                    <th className={`${th} text-right`}>Qtr high</th>
                    <th className={`${th} text-right`}>Price chg %</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const a = ACTIVITY[r.activity] ?? ACTIVITY.unavailable;
                    return (
                      <tr key={r.quarter} className={`border-b border-border/50 hover:bg-muted/20 ${i % 2 ? "bg-muted/10" : ""}`} data-testid={`row-quarter-${r.quarter}`}>
                        <td className={`${td} font-mono font-semibold`}>
                          {r.quarter}
                          <span className="block text-[11px] font-normal text-muted-foreground">{r.reportDate ?? DASH}</span>
                        </td>
                        <td className={`${td} font-mono text-xs text-muted-foreground`}>{r.filingDate ?? DASH}</td>
                        <td className={td}>
                          <span title={a.title} className={`inline-flex rounded border px-1.5 py-0.5 text-[11px] font-medium ${a.cls}`}>{a.text}</span>
                        </td>
                        <td className={num}>{fmtShares(r.shares)}</td>
                        <td className={`${num} ${tone(r.sharesChange)}`}>{fmtShares(r.sharesChange, true)}</td>
                        <td className={`${num} ${tone(r.sharesChangePct)}`}>{fmtPct(r.sharesChangePct, true)}</td>
                        <td className={num}>{fmtUsd(r.marketValue)}</td>
                        <td className={`${num} font-semibold`}>{fmtPct(r.allocationPct)}</td>
                        <td className={num}>{fmtPrice(r.low, currency)}</td>
                        <td className={num}>{fmtPrice(r.high, currency)}</td>
                        <td className={`${num} ${tone(r.priceChangePct)}`}>{fmtPct(r.priceChangePct, true)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <div className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5 text-sm font-medium text-foreground"><Info className="h-3.5 w-3.5" /> Reading this table</div>
        <ul className="mt-2 list-disc pl-5 space-y-1">
          <li>13F filings show only the net change in reported shares between quarter ends, not the actual trades made during the quarter.</li>
          <li>Stock splits, spin-offs and reorganizations can change share counts without any buying or selling.</li>
          <li>Price change % is the quarter-end close versus the prior quarter-end close. It is not the fund's actual execution return.</li>
          <li>Missing quarters or older filings awaiting restoration can prevent a comparison. Non-common securities do not obscure common-share history. Unknown values show {DASH}, never zero.</li>
          <li>Market value is reported in USD; prices use the returned trading currency{currency ? ` (${currency})` : ""}.</li>
        </ul>
      </div>
    </section>
  );
}
