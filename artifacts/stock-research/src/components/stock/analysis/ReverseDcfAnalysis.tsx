import { useState, useMemo } from "react";
import type { DcfInputs } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { calculateReverseDcf } from "@/lib/dcf-calculations";
import { Badge } from "@/components/ui/badge";
import { TrendingUp } from "lucide-react";
import { EditableField, EditableInputsCard, ModelTopHero } from "../models/EditableModelInputs";

interface Props {
  dcfInputs: DcfInputs;
}

function fmt(n: number | null, decimals = 2): string {
  if (n == null) return "N/A";
  return n.toFixed(decimals);
}

function fmtB(n: number | null): string {
  if (n == null) return "N/A";
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  return `$${n.toFixed(0)}`;
}

export default function ReverseDcfAnalysis({ dcfInputs }: Props) {
  const defaultTermG = 1;
  const defaultDiscount = dcfInputs.valuationBasis === "affo" ? 10 : 12;
  const defaultFcf = (dcfInputs.freeCashFlow ?? 0) / 1e9;
  const defaultShares = (dcfInputs.sharesOutstanding ?? 0) / 1e9;
  const defaultNetDebt = (dcfInputs.netDebt ?? 0) / 1e9;
  const reportedAffoPerShare = dcfInputs.affo.perShare;
  const defaultAffoPerShare = reportedAffoPerShare ?? 0;

  const [basis, setBasis] = useState<"fcf" | "affo">(dcfInputs.valuationBasis);
  const [termG, setTermG] = useState(defaultTermG);
  const [discount, setDiscount] = useState(defaultDiscount);
  const [fcf, setFcf] = useState<number>(defaultFcf);
  const [shares, setShares] = useState<number>(defaultShares);
  const [netDebt, setNetDebt] = useState<number>(defaultNetDebt);
  const [affoPerShare, setAffoPerShare] = useState<number>(defaultAffoPerShare);
  const isAffo = basis === "affo";
  const isModified =
    basis !== dcfInputs.valuationBasis ||
    termG !== defaultTermG ||
    discount !== defaultDiscount ||
    (isAffo
      ? Math.abs(affoPerShare - defaultAffoPerShare) > 1e-6
      : Math.abs(fcf - defaultFcf) > 1e-6 ||
        Math.abs(shares - defaultShares) > 1e-6 ||
        Math.abs(netDebt - defaultNetDebt) > 1e-6);

  const resetInputs = () => {
    setBasis(dcfInputs.valuationBasis);
    setTermG(defaultTermG);
    setDiscount(defaultDiscount);
    setFcf(defaultFcf);
    setShares(defaultShares);
    setNetDebt(defaultNetDebt);
    setAffoPerShare(defaultAffoPerShare);
  };
  const mortgageBlocked =
    isAffo && dcfInputs.reitClassification.kind === "mortgage_reit";

  const currentPrice = dcfInputs.currentPrice;

  const { result, error } = useMemo(() => {
    if (mortgageBlocked) return { result: null, error: "AFFO Reverse DCF is unavailable for mortgage REITs." };
    return calculateReverseDcf({
      termG, discount,
      cashFlow: isAffo ? affoPerShare : fcf * 1e9,
      shares: isAffo ? 1 : shares * 1e9,
      netDebt: isAffo ? 0 : netDebt * 1e9,
    }, currentPrice ?? NaN, isAffo ? "AFFO per share" : "Free cash flow");
  }, [termG, discount, fcf, shares, netDebt, currentPrice, isAffo, affoPerShare, mortgageBlocked]);

  const standardGrowth = isAffo ? [4, 3, 2] : [10, 5, 3];

  function verdictColor(g1: number): string {
    if (g1 <= 0) return "text-emerald-600";
    if (g1 <= 5) return "text-emerald-600";
    if (g1 <= 10) return "text-amber-600";
    if (g1 <= 20) return "text-rose-600";
    return "text-rose-700";
  }

  function verdictLabel(g1: number): string {
    if (g1 <= 0) return "Very conservative expectations — stock may be undervalued.";
    if (g1 <= 5) return "Low growth expectations — stock could be a value opportunity.";
    if (g1 <= 10) return "Moderate growth priced in — stock is fairly valued.";
    if (g1 <= 20) return "High growth required — stock is pricing in optimistic assumptions.";
    return "Extremely high growth baked in — significant execution risk if growth disappoints.";
  }

  return (
    <div className="space-y-6">
      <ModelTopHero
        bestSuitedTo="Checking what multi-year growth rate the market is currently pricing into a stock's share price — without having to guess growth yourself."
        bestFor={
          <>
            A <strong className="text-foreground">Reverse DCF</strong> asks what growth rate the company must achieve to justify its current stock price.{" "}
            {isAffo ? (
              <>For equity REITs, it projects <strong className="text-foreground">AFFO per share</strong> and discounts that after-interest equity cash flow directly, without subtracting net debt.</>
            ) : (
              <>For other companies, it projects free cash flow and subtracts net debt before calculating per-share value.</>
            )}{" "}
            Later growth phases scale to 50% and 30% of the initial five-year rate.
          </>
        }
        sideExtra={
          <Card className="border-border">
            <CardContent className="pt-3.5 pb-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Classification
                </p>
                <Badge variant="secondary" className="text-[11px]">
                  {dcfInputs.reitClassification.confidence} confidence
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {dcfInputs.reitClassification.reason} Source: {dcfInputs.reitClassification.source}
                {dcfInputs.reitClassification.industry
                  ? ` (${dcfInputs.reitClassification.industry})`
                  : ""}
              </p>
            </CardContent>
          </Card>
        }
        editablePanel={
          <EditableInputsCard
            title={`Reverse DCF Inputs — ${isAffo ? "AFFO Basis" : "FCF Basis"}`}
            subtitle={`Edit any highlighted field below — implied growth updates live. Financial inputs pre-filled from ${dcfInputs.dataYear}.`}
            isModified={isModified}
            onReset={resetInputs}
            headerAction={
              <div className="flex rounded-md border border-blue-200 bg-white/90 p-0.5" aria-label="Valuation basis">
                {(["fcf", "affo"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setBasis(option)}
                    className={`rounded px-2.5 py-0.5 text-xs font-medium cursor-pointer transition-colors ${
                      basis === option ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {option.toUpperCase()}
                  </button>
                ))}
              </div>
            }
            contentClassName="space-y-4"
          >
            {basis !== dcfInputs.valuationBasis && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                Manual override active. Automatic basis: {dcfInputs.valuationBasis.toUpperCase()}.
              </p>
            )}
            {mortgageBlocked && (
              <p className="text-sm text-rose-700 font-medium bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
                Mortgage REITs are not supported by this AFFO Reverse DCF. Use a book-value, spread, and leverage model instead.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <EditableField
                label="Discount Rate"
                value={discount}
                onChange={setDiscount}
                unit="%"
                isModified={discount !== defaultDiscount}
                hint={isAffo ? "REIT default: 10%" : "Equity default: 12%"}
              />
              <EditableField
                label="Terminal Growth Rate"
                value={termG}
                onChange={setTermG}
                unit="%"
                isModified={termG !== defaultTermG}
                hint="Default 1%"
              />
              {isAffo ? (
                <EditableField
                  label="AFFO per Share"
                  value={affoPerShare}
                  onChange={setAffoPerShare}
                  unit="$"
                  isModified={Math.abs(affoPerShare - defaultAffoPerShare) > 1e-6}
                  hint={reportedAffoPerShare != null ? `Reported: $${fmt(reportedAffoPerShare)}` : "Required manual input"}
                />
              ) : (
                <>
                  <EditableField
                    label="Free Cash Flow"
                    value={fcf}
                    onChange={setFcf}
                    unit="$B"
                    isModified={Math.abs(fcf - defaultFcf) > 1e-6}
                  />
                  <EditableField
                    label="Shares Outstanding"
                    value={shares}
                    onChange={setShares}
                    unit="B"
                    isModified={Math.abs(shares - defaultShares) > 1e-6}
                  />
                  <EditableField
                    label="Net Debt"
                    value={netDebt}
                    onChange={setNetDebt}
                    unit="$B"
                    isModified={Math.abs(netDebt - defaultNetDebt) > 1e-6}
                  />
                </>
              )}
            </div>

            {isAffo && (
              <div className="rounded-md bg-muted/50 border border-border/60 p-3 text-xs space-y-1">
                <p className="font-semibold text-foreground">Company-reported AFFO (read-only)</p>
                <p>{dcfInputs.affo.status === "reported" ? `${dcfInputs.affo.perShare != null ? `$${fmt(dcfInputs.affo.perShare)} per share` : fmtB(dcfInputs.affo.total)} for period ${dcfInputs.affo.period}` : "Unavailable"}</p>
                <p className="text-muted-foreground">{dcfInputs.affo.source ?? dcfInputs.affo.note}</p>
                {dcfInputs.affo.concept && <p className="text-muted-foreground">SEC concept: {dcfInputs.affo.concept}</p>}
              </div>
            )}
          </EditableInputsCard>
        }
      />

      {/* Results */}
      <div className="space-y-4">
          {result && currentPrice && (
            <>
              {/* Key Result */}
              <Card className="border-primary/30 bg-primary/5">
                <CardContent className="pt-5 pb-5">
                  <div className="text-center space-y-2">
                    <p className="text-sm text-muted-foreground">Implied 5-Year Growth Rate (Years 1–5)</p>
                    <p className={`text-5xl font-bold font-mono ${verdictColor(result.impliedG1)}`}>
                      {fmt(result.impliedG1)}%
                    </p>
                    <p className="text-sm text-muted-foreground">
                      at a current price of <span className="font-mono font-semibold text-foreground">${fmt(currentPrice)}</span>
                    </p>
                  </div>
                  <div className="mt-4 flex items-start gap-2 bg-background/60 rounded-lg p-3">
                    <TrendingUp className={`w-4 h-4 mt-0.5 shrink-0 ${verdictColor(result.impliedG1)}`} />
                    <p className={`text-sm font-medium ${verdictColor(result.impliedG1)}`}>
                      {verdictLabel(result.impliedG1)}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Comparison with Standard Assumptions */}
              <Card className="border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">Implied vs. Standard Assumptions</CardTitle>
                </CardHeader>
                <CardContent>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-2 text-muted-foreground font-medium text-xs">Phase</th>
                        <th className="text-right py-2 text-muted-foreground font-medium text-xs">Market Implied</th>
                        <th className="text-right py-2 text-muted-foreground font-medium text-xs">Standard Default</th>
                        <th className="text-right py-2 text-muted-foreground font-medium text-xs">Difference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { label: "Years 1–5", implied: result.impliedG1, standard: standardGrowth[0] },
                        { label: "Years 6–10", implied: result.impliedG2, standard: standardGrowth[1] },
                        { label: "Years 11–15", implied: result.impliedG3, standard: standardGrowth[2] },
                        { label: "Terminal", implied: termG, standard: 1 },
                        { label: "Discount Rate", implied: discount, standard: isAffo ? 10 : 12 },
                      ].map(({ label, implied, standard }) => {
                        const diff = implied - standard;
                        return (
                          <tr key={label} className="border-b border-border/50">
                            <td className="py-2 text-xs font-medium">{label}</td>
                            <td className={`py-2 text-right font-mono text-xs font-semibold ${verdictColor(implied)}`}>{fmt(implied)}%</td>
                            <td className="py-2 text-right font-mono text-xs text-muted-foreground">{fmt(standard)}%</td>
                            <td className={`py-2 text-right font-mono text-xs font-semibold ${diff > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                              {diff > 0 ? "+" : ""}{fmt(diff)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="text-xs text-muted-foreground mt-3">
                    A positive difference means the market expects <em>more</em> growth than the standard assumption. A negative difference means the market is pricing in <em>less</em> — a potential value signal.
                  </p>
                </CardContent>
              </Card>

              {/* 15-Year Table */}
              <Card className="border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">Implied 15-Year {isAffo ? "AFFO per Share" : "Cash Flow"} Projection</CardTitle>
                  <p className="text-xs text-muted-foreground">These are the {isAffo ? "per-share equity cash flows" : "cash flows"} the market is effectively pricing in at the current stock price.</p>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border bg-muted/40">
                          <th className="text-left px-4 py-2 font-semibold text-muted-foreground">Year</th>
                          <th className="text-right px-4 py-2 font-semibold text-muted-foreground">Growth</th>
                          <th className="text-right px-4 py-2 font-semibold text-muted-foreground">{isAffo ? "AFFO / Share" : "Free Cash Flow"}</th>
                          <th className="text-right px-4 py-2 font-semibold text-muted-foreground">Present Value</th>
                          <th className="text-right px-4 py-2 font-semibold text-muted-foreground">Cumulative PV</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.rows.map((row) => (
                          <tr key={row.year} className={`border-b border-border/50 hover:bg-muted/30 ${row.year === 5 || row.year === 10 ? "bg-primary/5" : ""}`}>
                            <td className="px-4 py-1.5 font-mono font-medium">{row.year}</td>
                            <td className="px-4 py-1.5 font-mono text-right text-muted-foreground">{fmt(row.growthRate)}%</td>
                            <td className="px-4 py-1.5 font-mono text-right">{isAffo ? `$${fmt(row.cashFlow)}` : fmtB(row.cashFlow)}</td>
                            <td className="px-4 py-1.5 font-mono text-right text-primary">{isAffo ? `$${fmt(row.pv)}` : fmtB(row.pv)}</td>
                            <td className="px-4 py-1.5 font-mono text-right">{isAffo ? `$${fmt(row.cumPV)}` : fmtB(row.cumPV)}</td>
                          </tr>
                        ))}
                        <tr className="border-b border-border bg-muted/40 font-semibold">
                          <td className="px-4 py-2" colSpan={3}>Terminal Value (Year 16+)</td>
                          <td className="px-4 py-2 font-mono text-right text-primary">{isAffo ? `$${fmt(result.terminalPV)}` : fmtB(result.terminalPV)}</td>
                          <td className="px-4 py-2 font-mono text-right">{isAffo ? `$${fmt(result.totalPV)}` : fmtB(result.totalPV)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}

          {!result && (
            <Card className="border-border">
              <CardContent className="pt-8 pb-8 text-center text-muted-foreground text-sm" role="status" aria-live="polite">
                <p className="font-semibold text-foreground mb-2">Cannot calculate Reverse DCF</p>
                <p>{error}</p>
              </CardContent>
            </Card>
          )}
      </div>
    </div>
  );
}
