import { HOLDINGS_VERSION } from "./thirteen-f-security";

type Stored = { accessionNumber: string; periodLabel: string; holdingsVersion: number };
type Stub = { accessionNumber: string; reportDate: string; filingDate: string; fetchCik: string };

/** A legacy linked-entity filing must be restored even though that quarter is
 * already present. Only a different accession is excluded as a duplicate. */
export function select13fImports<T extends Stub>(
  stubs: T[], existing: Stored[], cik: string, latestOnly: boolean, cutoff = "2016-01-01",
): T[] {
  const complete = new Set(existing.filter(f => f.holdingsVersion >= HOLDINGS_VERSION).map(f => f.accessionNumber));
  const known = new Set(existing.map(f => f.accessionNumber));
  const periods = new Set(existing.map(f => f.periodLabel));
  const pending = stubs.filter(s => {
    if (s.reportDate < cutoff || complete.has(s.accessionNumber)) return false;
    const q = `Q${Math.ceil(Number(s.reportDate.slice(5, 7)) / 3)} ${s.reportDate.slice(0, 4)}`;
    return s.fetchCik === cik || !periods.has(q) || known.has(s.accessionNumber);
  }).sort((a, b) => b.reportDate.localeCompare(a.reportDate) || b.filingDate.localeCompare(a.filingDate));
  if (!latestOnly) return pending;
  const seen = new Set<string>();
  return pending.filter(s => {
    if (seen.has(s.reportDate)) return false;
    seen.add(s.reportDate);
    return true;
  }).slice(0, 2);
}
