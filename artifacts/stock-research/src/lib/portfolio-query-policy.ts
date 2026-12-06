/** Keep portfolio snapshots for this browser session; navigation is not a refresh. */
export const portfolioQueryOptions = {
  staleTime: Infinity,
  gcTime: Infinity,
  refetchOnMount: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  refetchInterval: false,
} as const;

export interface ScheduledPortfolio {
  status?: string;
  nextRebalanceDate?: string | null;
  cohorts?: { nextDate: string }[];
}

/** Date-only actions become due early on their New York trading date.
 * Poll unfinished actions gently until the server records their execution.
 */
export function portfolioRefreshAt(
  data: ScheduledPortfolio | undefined,
  updatedAt: number,
): number | null {
  if (!data || !updatedAt) return null;
  if (data.status === "pending") return updatedAt + 60_000;
  const dates = [
    data.nextRebalanceDate,
    ...(data.cohorts?.map((cohort) => cohort.nextDate) ?? []),
  ].filter((date): date is string => !!date);
  const timestamps = dates.map((date) => Date.parse(`${date.slice(0, 10)}T00:00:00-05:00`))
    .filter(Number.isFinite);
  if (!timestamps.length) return null;
  // An overdue action may be waiting for a trading close or source data.
  return Math.max(Math.min(...timestamps), updatedAt + 60 * 60_000);
}
