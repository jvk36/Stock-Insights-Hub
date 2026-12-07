export interface DcfParams {
  g1: number;
  g2: number;
  g3: number;
  termG: number;
  discount: number;
  cashFlow: number;
  shares: number;
  netDebt: number;
}

export interface DcfRow {
  year: number;
  growthRate: number;
  cashFlow: number;
  pv: number;
  cumPV: number;
}

export interface DcfResult {
  rows: DcfRow[];
  terminalValue: number;
  terminalPV: number;
  sumPV: number;
  totalPV: number;
  equityValue: number;
  intrinsicValue: number;
}

export function dcfInputError(
  p: DcfParams,
  cashFlowLabel = "Free cash flow",
): string | null {
  if (!Number.isFinite(p.cashFlow)) return `${cashFlowLabel} must be a valid number.`;
  if (p.cashFlow <= 0) return `${cashFlowLabel} is ${p.cashFlow < 0 ? "negative" : "zero"}. This model requires positive cash flow.`;
  if (!Number.isFinite(p.shares) || p.shares <= 0) return "Shares outstanding must be greater than zero.";
  if (![p.discount, p.termG].every(Number.isFinite)) return "Discount and terminal growth rates must be valid numbers.";
  if (p.discount <= p.termG) return "The discount rate must be greater than the terminal growth rate.";
  if (p.discount <= -100 || p.termG <= -100) return "Discount and terminal growth rates must be greater than −100%.";
  if (![p.g1, p.g2, p.g3].every((g) => Number.isFinite(g) && g > -100)) return "Each projected growth rate must be a valid number greater than −100%.";
  if (!Number.isFinite(p.netDebt)) return "Net debt must be a valid number.";
  return null;
}

export function calculateDcf(p: DcfParams): DcfResult | null {
  if (dcfInputError(p)) return null;

  const r = p.discount / 100;
  const growthRates = [p.g1 / 100, p.g2 / 100, p.g3 / 100];
  const termG = p.termG / 100;
  const rows: DcfRow[] = [];
  let cashFlow = p.cashFlow;
  let cumulativePv = 0;

  for (let year = 1; year <= 15; year++) {
    const phase = year <= 5 ? 0 : year <= 10 ? 1 : 2;
    cashFlow *= 1 + growthRates[phase];
    const pv = cashFlow / Math.pow(1 + r, year);
    cumulativePv += pv;
    rows.push({
      year,
      growthRate: [p.g1, p.g2, p.g3][phase],
      cashFlow,
      pv,
      cumPV: cumulativePv,
    });
  }

  const terminalValue =
    (rows[14].cashFlow * (1 + termG)) / (r - termG);
  const terminalPV = terminalValue / Math.pow(1 + r, 15);
  const totalPV = cumulativePv + terminalPV;
  const equityValue = totalPV - p.netDebt;
  if (![terminalValue, terminalPV, totalPV, equityValue, equityValue / p.shares].every(Number.isFinite)) return null;

  return {
    rows,
    terminalValue,
    terminalPV,
    sumPV: cumulativePv,
    totalPV,
    equityValue,
    intrinsicValue: equityValue / p.shares,
  };
}

export function calculateReverseDcf(
  p: Omit<DcfParams, "g1" | "g2" | "g3">,
  targetPrice: number,
  cashFlowLabel = "Free cash flow",
): { result: (DcfResult & { impliedG1: number; impliedG2: number; impliedG3: number }) | null; error: string | null } {
  const error = dcfInputError({ ...p, g1: 0, g2: 0, g3: 0 }, cashFlowLabel);
  if (error) return { result: null, error };
  if (!Number.isFinite(targetPrice) || targetPrice <= 0) return { result: null, error: "A positive current share price is required." };
  const targetPV = targetPrice * p.shares + p.netDebt;
  if (!Number.isFinite(targetPV) || targetPV <= 0) return { result: null, error: "Current price and net debt imply a nonpositive cash-flow value, which this model cannot match with positive cash flow." };
  const evalAt = (g: number) => calculateDcf({ ...p, g1: g, g2: g * 0.5, g3: g * 0.3 });
  let lo = -50;
  let hi = 150;
  const lower = evalAt(lo);
  const upper = evalAt(hi);
  if (!lower || !upper || targetPV < lower.totalPV || targetPV > upper.totalPV) {
    return { result: null, error: "No implied growth rate matches the current price within this model’s −50% to 150% search range." };
  }
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    const valuation = evalAt(mid);
    if (!valuation) return { result: null, error: "These inputs produce a valuation outside the supported numerical range." };
    if (valuation.totalPV < targetPV) lo = mid;
    else hi = mid;
  }
  const impliedG1 = (lo + hi) / 2;
  const valuation = evalAt(impliedG1);
  if (!valuation || Math.abs(valuation.intrinsicValue - targetPrice) > Math.max(0.000001, targetPrice * 0.000001)) {
    return { result: null, error: "The growth-rate calculation did not converge to the current price." };
  }
  return { result: { ...valuation, impliedG1, impliedG2: impliedG1 * 0.5, impliedG3: impliedG1 * 0.3 }, error: null };
}