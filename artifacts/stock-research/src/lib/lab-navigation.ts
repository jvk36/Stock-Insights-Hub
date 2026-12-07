export const FUNDAMENTAL_VIEWS = [
  "overview", "indicators", "screener", "board-leadership", "buybacks", "insider-activity",
] as const;

export function fundamentalView(search: string): string {
  const requested = new URLSearchParams(search).get("fundamentals");
  return FUNDAMENTAL_VIEWS.find((view) => view === requested) ?? "overview";
}

/** Ticker changes within the Lab retain the current tool; external ticker links remain literal. */
export function labTickerHref(symbol: string, search: string): string {
  const query = new URLSearchParams(search).toString();
  return `/stock/${encodeURIComponent(symbol)}${query ? `?${query}` : ""}`;
}
