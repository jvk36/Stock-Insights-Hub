import type { IntrinsicValuationPoint } from "@workspace/api-zod";

export interface QuarterlyEps {
  date: string;
  eps: number;
}

const DAY = 86_400_000;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** g is in percentage points: 20 means 20%, not 0.20. */
export function intrinsicTargetPe(g: number | null): number | null {
  if (g == null || !finite(g)) return null;
  const pe = g < 0 ? 15 : g < 5 ? Math.min(15, 8.5 + 2 * g) : g <= 15 ? 15 : Math.min(g, 30);
  return pe > 0 && finite(pe) ? pe : null;
}

/** Revalue the displayed window using one CAGR between its EPS endpoints. */
export function intrinsicValuationWindow(
  history: IntrinsicValuationPoint[], startDate = "",
): IntrinsicValuationPoint[] {
  const rows = history.filter(p => p.date >= startDate);
  const endpoints = rows.filter(p => p.blendedEps != null && finite(p.blendedEps));
  const first = endpoints[0];
  const last = endpoints.at(-1);
  const years = first && last ? (Date.parse(last.date) - Date.parse(first.date)) / (365.25 * DAY) : 0;
  // A signed/zero starting EPS or negative ending EPS has no conventional
  // earnings CAGR. Negative-EPS nodes are incalculable rather than negative.
  const growth = years >= 1 && first?.blendedEps != null && first.blendedEps > 0
    && last?.blendedEps != null && last.blendedEps >= 0
    ? ((last.blendedEps / first.blendedEps) ** (1 / years) - 1) * 100 : null;
  const g = growth != null && !Number.isNaN(growth) ? Math.min(growth, 30) : null;
  const cagrUnavailableReason = years < 1
    ? "At least one year between comparable EPS observations is required to calculate endpoint EPS CAGR."
    : first?.blendedEps == null || first.blendedEps <= 0
      ? "Starting EPS in the selected range is non-positive, so endpoint EPS CAGR cannot be computed."
      : last?.blendedEps == null || last.blendedEps < 0
        ? "Ending EPS in the selected range is negative, so endpoint EPS CAGR cannot be computed."
        : "Endpoint EPS CAGR could not be computed for the selected range.";
  return rows.map(p => {
    const eps = p.blendedEps;
    if (eps == null) {
      return {
        ...p, growthPercent: g, targetPe: null, fairValue: null,
        unavailableReason: p.unavailableReason,
      };
    }
    if (eps < 0) {
      return {
        ...p, growthPercent: g, targetPe: null, fairValue: null,
        unavailableReason: "EPS is negative, so an earnings-multiple fair value would be negative.",
      };
    }
    const pe = intrinsicTargetPe(g);
    const fairValue = pe != null ? eps * pe : null;
    return {
      ...p, growthPercent: g, targetPe: pe,
      fairValue: fairValue != null && fairValue >= 0 ? fairValue : null,
      unavailableReason: pe == null ? cagrUnavailableReason : null,
    };
  });
}

function consecutive(rows: QuarterlyEps[]): boolean {
  return rows.length === 4 && rows.every((row, i) => {
    if (!i) return true;
    const days = (Date.parse(row.date) - Date.parse(rows[i - 1].date)) / DAY;
    return days >= 65 && days <= 115;
  }) && (Date.parse(rows[3].date) - Date.parse(rows[0].date)) / DAY <= 310;
}

export function intrinsicValuationHistory(
  quarters: QuarterlyEps[],
  estimate: { date: string; eps: number } | null,
  asOf: string,
  reportedTtms: QuarterlyEps[] = [],
): IntrinsicValuationPoint[] {
  const unique = new Map(quarters.filter(q => finite(q.eps) && Number.isFinite(Date.parse(q.date)) && q.date <= asOf).map(q => [q.date, q]));
  const sorted = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date));
  const ttms = sorted.map((row, i) => {
    const window = sorted.slice(Math.max(0, i - 3), i + 1);
    return { ...row, ttm: consecutive(window) ? window.reduce((sum, q) => sum + q.eps, 0) : null };
  });
  let history: IntrinsicValuationPoint[] = ttms.map(row => {
    return {
      date: row.date, periodEnd: row.date, reportedTtmEps: row.ttm, projectedTtmEps: null,
      blendedEps: row.ttm, growthPercent: null, targetPe: null, fairValue: null,
      isBlended: false, unavailableReason: row.ttm == null ? "Four consecutive reported quarters are required for TTM EPS." : null,
    };
  });
  // Reported trailing EPS is already a full-year figure. It can fill dates where
  // the quarterly feed lacks the four inputs, without annualizing a partial year.
  const byDate = new Map(history.map(p => [p.date, p]));
  for (const row of reportedTtms) {
    if (!finite(row.eps) || !Number.isFinite(Date.parse(row.date)) || row.date > asOf) continue;
    if (byDate.get(row.date)?.reportedTtmEps != null) continue;
    byDate.set(row.date, {
      date: row.date, periodEnd: row.date, reportedTtmEps: row.eps,
      projectedTtmEps: null, blendedEps: row.eps, growthPercent: null,
      targetPe: null, fairValue: null, isBlended: false, unavailableReason: null,
    });
  }
  history = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const latest = history.at(-1);
  if (!latest) return history;
  const lastFour = sorted.slice(-4);
  const stale = Date.parse(asOf) - Date.parse(latest.periodEnd) > 190 * DAY;
  const estimateIsNext = estimate && finite(estimate.eps)
    && Date.parse(estimate.date) - Date.parse(latest.periodEnd) >= 65 * DAY
    && Date.parse(estimate.date) - Date.parse(latest.periodEnd) <= 115 * DAY;
  const projected = latest.reportedTtmEps != null && consecutive(lastFour)
    && lastFour.at(-1)?.date === latest.periodEnd && estimateIsNext && !stale
    ? latest.reportedTtmEps - lastFour[0].eps + estimate.eps
    : null;
  const blended = projected != null && latest.reportedTtmEps != null ? (latest.reportedTtmEps + projected) / 2 : null;
  let reason = latest.unavailableReason;
  if (stale) reason = "The most recent reported quarter is stale; no current valuation is shown.";
  else if (!estimateIsNext) reason = "Consensus EPS for the immediately following fiscal quarter is unavailable.";
  history.push({
    ...latest, date: asOf, projectedTtmEps: projected, blendedEps: blended, isBlended: true,
    fairValue: null,
    unavailableReason: reason,
  });
  return intrinsicValuationWindow(history);
}

export interface EpsFact {
  start?: string;
  end: string;
  val: number;
  filed?: string;
  form?: string;
}
export interface EpsSplit {
  date: Date;
  numerator?: number;
  denominator?: number;
}

/** Normalize each fact BEFORE rolling TTM; filed dates prevent double-adjusting restatements. */
export function secQuarterlyEps(facts: EpsFact[], splits: EpsSplit[]): QuarterlyEps[] {
  const normalized = facts.filter(f => ["10-Q", "10-K", "10-Q/A", "10-K/A"].includes(f.form ?? "")
    && finite(f.val) && f.start && Number.isFinite(Date.parse(f.end))).map(f => ({
      ...f,
      val: splits.reduce((v, s) => s.date.getTime() > Date.parse(f.filed ?? f.end) && (s.numerator ?? 0) > 0 && (s.denominator ?? 0) > 0
        ? v * s.denominator! / s.numerator! : v, f.val),
      days: (Date.parse(f.end) - Date.parse(f.start!)) / DAY,
    })).sort((a, b) => (a.filed ?? "").localeCompare(b.filed ?? ""));
  const quarters = new Map<string, QuarterlyEps>();
  for (const f of normalized) if (f.days >= 60 && f.days <= 115) quarters.set(f.end, { date: f.end, eps: f.val });
  // Q4 is often only disclosed through annual and nine-month EPS. Both must
  // describe the same fiscal year and already be on the current split basis.
  const annuals = new Map(normalized.filter(f => f.days >= 330 && f.days <= 380).map(f => [f.end, f]));
  for (const annual of annuals.values()) {
    if (quarters.has(annual.end)) continue;
    const nineMonth = normalized.filter(f => f.start === annual.start && f.days >= 240 && f.days <= 300
      && (Date.parse(annual.end) - Date.parse(f.end)) / DAY >= 65
      && (Date.parse(annual.end) - Date.parse(f.end)) / DAY <= 115).at(-1);
    if (nineMonth) quarters.set(annual.end, { date: annual.end, eps: annual.val - nineMonth.val });
  }
  return [...quarters.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Only reconcile historical reporting/share units when multiple overlaps agree. */
export function reconciledListingEps(
  statements: QuarterlyEps[], listing: QuarterlyEps[], financialToUsd: number,
): QuarterlyEps[] | null {
  if (!(financialToUsd > 0) || !finite(financialToUsd)) return null;
  const ratios: number[] = [];
  for (const row of statements) {
    const overlap = listing.find(q => Math.abs(Date.parse(q.date) - Date.parse(row.date)) <= 35 * DAY);
    if (overlap && Math.abs(row.eps * financialToUsd) > 0.005 && Math.abs(overlap.eps) > 0.005) {
      const ratio = overlap.eps / (row.eps * financialToUsd);
      if (ratio > 0 && finite(ratio)) ratios.push(ratio);
    }
  }
  if (ratios.length < 2) return null;
  ratios.sort((a, b) => a - b);
  const median = ratios[Math.floor(ratios.length / 2)];
  // Require a recognizable depositary share ratio, not an arbitrary multiplier
  // that might be explained by GAAP-versus-adjusted EPS instead of units.
  const known = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 20, 25, 50, 100];
  const ratio = known.find(r => Math.abs(median / r - 1) <= 0.08);
  if (ratio == null || ratios.some(r => Math.abs(r / ratio - 1) > 0.12)) return null;
  return statements.map(q => ({ date: q.date, eps: q.eps * financialToUsd * ratio }));
}
