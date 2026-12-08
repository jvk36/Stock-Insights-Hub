import { useState, useMemo } from "react";
import type { DcfInputs } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { calculateDcf, dcfInputError, type DcfResult } from "@/lib/dcf-calculations";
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

function fmtShares(n: number | null): string {
  if (n == null) return "N/A";
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  return n.toFixed(0);
}

export default function DcfAnalysis({ dcfInputs }: Props) {
  const defaultG1 = dcfInputs.valuationBasis === "affo" ? 4 : 10;
  const defaultG2 = dcfInputs.valuationBasis === "affo" ? 3 : 5;
  const defaultG3 = dcfInputs.valuationBasis === "affo" ? 2 : 3;
  const defaultTermG = 1;
  const defaultDiscount = dcfInputs.valuationBasis === "affo" ? 10 : 12;
  const defaultFcf = (dcfInputs.freeCashFlow ?? 0) / 1e9;
  const defaultShares = (dcfInputs.sharesOutstanding ?? 0) / 1e9;
  const defaultNetDebt = (dcfInputs.netDebt ?? 0) / 1e9;
  const reportedAffoPerShare = dcfInputs.affo.perShare;
  const defaultAffoPerShare = reportedAffoPerShare ?? 0;

  const [basis, setBasis] = useState<"fcf" | "affo">(dcfInputs.valuationBasis);
  const [g1, setG1] = useState(defaultG1);
  const [g2, setG2] = useState(defaultG2);
  const [g3, setG3] = useState(defaultG3);
  const [termG, setTermG] = useState(defaultTermG);
  const [discount, setDiscount] = useState(defaultDiscount);
  const [fcf, setFcf] = useState<number>(defaultFcf);
  const [shares, setShares] = useState<number>(defaultShares);
  const [netDebt, setNetDebt] = useState<number>(defaultNetDebt);
  const [affoPerShare, setAffoPerShare] = useState<number>(defaultAffoPerShare);
  const isAffo = basis === "affo";
  const isModified =
    basis !== dcfInputs.valuationBasis ||
    g1 !== defaultG1 ||
    g2 !== defaultG2 ||
    g3 !== defaultG3 ||
    termG !== defaultTermG ||
    discount !== defaultDiscount ||
    (isAffo
      ? Math.abs(affoPerShare - defaultAffoPerShare) > 1e-6
      : Math.abs(fcf - defaultFcf) > 1e-6 ||
        Math.abs(shares - defaultShares) > 1e-6 ||
        Math.abs(netDebt - defaultNetDebt) > 1e-6);

  const resetInputs = () => {
    setBasis(dcfInputs.valuationBasis);
    setG1(defaultG1);
    setG2(defaultG2);
    setG3(defaultG3);
    setTermG(defaultTermG);
    setDiscount(defaultDiscount);
    setFcf(defaultFcf);
    setShares(defaultShares);
    setNetDebt(defaultNetDebt);
    setAffoPerShare(defaultAffoPerShare);
  };
  const mortgageBlocked =
    isAffo && dcfInputs.reitClassification.kind === "mortgage_reit";
  const inputError = mortgageBlocked
    ? "AFFO DCF is unavailable for mortgage REITs."
    : dcfInputError({
        g1, g2, g3, termG, discount,
        cashFlow: isAffo ? affoPerShare : fcf * 1e9,
        shares: isAffo ? 1 : shares * 1e9,
        netDebt: isAffo ? 0 : netDebt * 1e9,
      }, isAffo ? "AFFO per share" : "Free cash flow");

  const result = useMemo<DcfResult | null>(() => {
    if (discount <= termG || mortgageBlocked) return null;
    if (isAffo && affoPerShare <= 0) return null;
    if (!isAffo && (fcf <= 0 || shares <= 0)) return null;
    try {
      return calculateDcf({
        g1, g2, g3, termG, discount,
        cashFlow: isAffo ? affoPerShare : fcf * 1e9,
        shares: isAffo ? 1 : shares * 1e9,
        netDebt: isAffo ? 0 : netDebt * 1e9,
      });
    } catch {
      return null;
    }
  }, [g1, g2, g3, termG, discount, fcf, shares, netDebt, isAffo, affoPerShare, mortgageBlocked]);

  const currentPrice = dcfInputs.currentPrice;
  const margin = result && currentPrice
    ? ((result.intrinsicValue - currentPrice) / currentPrice) * 100
    : null;

  return (
    <div className="space-y-6">
      <ModelTopHero
        bestSuitedTo={
          isAffo
            ? "Equity REITs where Adjusted Funds From Operations (AFFO) per share better reflects recurring distributable cash flow than GAAP free cash flow."
            : "Cash-generative businesses with reasonably predictable multi-year free cash flows that can be projected and discounted back to present value."
        }
        bestFor={
          isAffo ? (
            <>
              For equity REITs, this model projects <strong className="text-foreground">AFFO per share</strong> and discounts those after-interest equity cash flows directly. Net debt is not subtracted. AFFO is used because ordinary free cash flow is distorted by real-estate depreciation and property investment.
            </>
          ) : (
            <>
              A <strong className="text-foreground">Discounted Cash Flow (DCF)</strong> model estimates a company&apos;s value today by projecting its future free cash flows and discounting them back to present value. The <em>discount rate</em> represents your required annual return.
            </>
          )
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
            title={`DCF Valuation Inputs — ${isAffo ? "AFFO Basis" : "FCF Basis"}`}
            subtitle={`Edit any highlighted field below — valuation updates live. Financial inputs pre-filled from ${dcfInputs.dataYear}.`}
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
            contentClassName="space-y-5"
          >
            {basis !== dcfInputs.valuationBasis && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                Manual override active. Automatic basis: {dcfInputs.valuationBasis.toUpperCase()}.
              </p>
            )}
            {mortgageBlocked && (
              <p className="text-sm text-rose-700 font-medium bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
                Mortgage REITs are not supported by this AFFO DCF. Use a book-value, spread, and leverage model instead.
              </p>
            )}

            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Growth Rate Assumptions
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <EditableField label="Years 1–5 Growth" value={g1} onChange={setG1} unit="%" isModified={g1 !== defaultG1} />
                <EditableField label="Years 6–10 Growth" value={g2} onChange={setG2} unit="%" isModified={g2 !== defaultG2} />
                <EditableField label="Years 11–15 Growth" value={g3} onChange={setG3} unit="%" isModified={g3 !== defaultG3} />
              </div>
            </div>

            <div className="pt-3 border-t border-border/70 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Discount, Terminal &amp; Financial Inputs ({dcfInputs.dataYear})
              </p>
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
                  hint="Default 1% (long-run GDP)"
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
                      hint={`Current: ${fmtB(dcfInputs.freeCashFlow ?? null)}`}
                    />
                    <EditableField
                      label="Shares Outstanding"
                      value={shares}
                      onChange={setShares}
                      unit="B"
                      isModified={Math.abs(shares - defaultShares) > 1e-6}
                      hint={`Current: ${fmtShares(dcfInputs.sharesOutstanding ?? null)}`}
                    />
                    <EditableField
                      label="Net Debt"
                      value={netDebt}
                      onChange={setNetDebt}
                      unit="$B"
                      isModified={Math.abs(netDebt - defaultNetDebt) > 1e-6}
                      hint={`Current: ${fmtB(dcfInputs.netDebt ?? null)} (negative = net cash)`}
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
            </div>
          </EditableInputsCard>
        }
      />

      {/* Results Panel */}
      <div className="space-y-4">
          {/* Key Result */}
          {result && (
            <Card className="border-primary/30 bg-primary/5">
              <CardContent className="pt-5 pb-5">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Intrinsic Value</p>
                    <p className="text-2xl font-bold font-mono text-primary">
                      ${fmt(result.intrinsicValue)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Current Price</p>
                    <p className="text-2xl font-bold font-mono">
                      ${fmt(currentPrice ?? null)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Margin of Safety</p>
                    <p className={`text-2xl font-bold font-mono ${margin != null && margin > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                      {margin != null ? `${margin > 0 ? "+" : ""}${fmt(margin)}%` : "N/A"}
                    </p>
                  </div>
                  <div>
                     <p className="text-xs text-muted-foreground mb-1">{isAffo ? "PV per Share" : "Total PV"}</p>
                    <p className="text-lg font-bold font-mono">
                       {isAffo ? `$${fmt(result.totalPV)}` : fmtB(result.totalPV)}
                    </p>
                  </div>
                </div>
                {margin != null && (
                  <p className="text-xs text-center text-muted-foreground mt-3">
                    {margin > 30
                      ? "Stock appears significantly undervalued — substantial margin of safety."
                      : margin > 10
                      ? "Stock appears modestly undervalued — some margin of safety."
                      : margin > -10
                      ? "Stock appears fairly valued near intrinsic value."
                      : margin > -30
                      ? "Stock appears modestly overvalued relative to this DCF."
                      : "Stock appears significantly overvalued — requires high growth assumptions to justify price."}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {/* PV Summary */}
          {result && (
            <Card className="border-border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold">Present Value Breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div className="bg-muted/50 rounded-lg p-3">
                    <p className="text-xs text-muted-foreground">PV of Years 1–15</p>
                    <p className="font-mono font-semibold mt-1">{isAffo ? `$${fmt(result.sumPV)}` : fmtB(result.sumPV)}</p>
                    <p className="text-xs text-muted-foreground mt-1">{fmt((result.sumPV / result.totalPV) * 100)}% of total</p>
                  </div>
                  <div className="bg-muted/50 rounded-lg p-3">
                    <p className="text-xs text-muted-foreground">PV of Terminal Value</p>
                    <p className="font-mono font-semibold mt-1">{isAffo ? `$${fmt(result.terminalPV)}` : fmtB(result.terminalPV)}</p>
                    <p className="text-xs text-muted-foreground mt-1">{fmt((result.terminalPV / result.totalPV) * 100)}% of total</p>
                  </div>
                  <div className="bg-muted/50 rounded-lg p-3">
                    <p className="text-xs text-muted-foreground">Equity Value</p>
                    <p className="font-mono font-semibold mt-1">{isAffo ? `$${fmt(result.equityValue)}` : fmtB(result.equityValue)}</p>
                    <p className="text-xs text-muted-foreground mt-1">{isAffo ? "No net debt subtraction" : "After net debt"}</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  <strong>Terminal value</strong> represents cash flows beyond year 15, growing at {termG}% forever. A high terminal value share (&gt;70%) signals heavy reliance on distant projections — treat with caution.
                </p>
              </CardContent>
            </Card>
          )}

          {/* 15-Year Cash Flow Table */}
          {result && (
            <Card className="border-border">
              <CardHeader className="pb-2">
                 <CardTitle className="text-sm font-semibold">15-Year Projected {isAffo ? "AFFO per Share" : "Cash Flows"}</CardTitle>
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
                        <tr
                          key={row.year}
                          className={`border-b border-border/50 hover:bg-muted/30 transition-colors ${
                            row.year === 5 || row.year === 10 ? "bg-primary/5" : ""
                          }`}
                        >
                          <td className="px-4 py-1.5 font-mono font-medium">
                            {row.year}
                            {row.year === 5 && <span className="ml-1 text-muted-foreground">(phase 1 end)</span>}
                            {row.year === 10 && <span className="ml-1 text-muted-foreground">(phase 2 end)</span>}
                            {row.year === 15 && <span className="ml-1 text-muted-foreground">(terminal base)</span>}
                          </td>
                          <td className="px-4 py-1.5 font-mono text-right text-muted-foreground">{row.growthRate}%</td>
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
          )}

          {!result && (
            <Card className="border-border">
              <CardContent className="pt-8 pb-8 text-center text-muted-foreground text-sm" role="status" aria-live="polite">
                <p className="font-semibold text-foreground mb-2">Cannot calculate DCF</p>
                <p>{inputError ?? "These inputs produce a valuation outside the supported numerical range."}</p>
              </CardContent>
            </Card>
          )}
      </div>
    </div>
  );
}
