export type HolderSort = "fund" | "value" | "allocation";
export type SortDirection = "asc" | "desc";

export function sortHolders<T extends { fundName: string; fundCik: string; marketValue: number; portfolioPct: number }>(
  holders: T[], column: HolderSort, direction: SortDirection,
): T[] {
  return [...holders].sort((a, b) => {
    const order = column === "fund" ? a.fundName.localeCompare(b.fundName)
      : column === "value" ? a.marketValue - b.marketValue : a.portfolioPct - b.portfolioPct;
    return order * (direction === "asc" ? 1 : -1)
      || a.fundName.localeCompare(b.fundName) || a.fundCik.localeCompare(b.fundCik);
  });
}
