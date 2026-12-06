import { useEffect } from "react";
import { portfolioRefreshAt, type ScheduledPortfolio } from "@/lib/portfolio-query-policy";

/** Long browser timers overflow after ~24 days; re-arm without fetching early. */
export function usePortfolioRefresh(
  query: {
    data: ScheduledPortfolio | undefined;
    dataUpdatedAt: number;
    errorUpdatedAt: number;
    isFetching: boolean;
    refetch: () => Promise<unknown>;
  },
  enabled = true,
) {
  const { data, dataUpdatedAt, errorUpdatedAt, isFetching, refetch } = query;
  useEffect(() => {
    const deadline = portfolioRefreshAt(data, Math.max(dataUpdatedAt, errorUpdatedAt));
    if (!enabled || isFetching || deadline === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        // React Query deduplicates this with any explicit user refresh.
        void refetch();
      } else {
        timer = setTimeout(schedule, Math.min(remaining, 24 * 60 * 60_000));
      }
    };
    schedule();
    return () => clearTimeout(timer);
  }, [data, dataUpdatedAt, errorUpdatedAt, enabled, isFetching, refetch]);
}
