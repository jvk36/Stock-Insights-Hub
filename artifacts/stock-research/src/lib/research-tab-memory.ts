export type ResearchTab = "blueprint" | "lab";

export function researchTab(path: string): ResearchTab | null {
  if (path === "/13f" || path.startsWith("/13f/")) return "blueprint";
  if (path === "/stock" || path.startsWith("/stock/")) return "lab";
  return null;
}

/** Only main-tab switches resume a page. Explicit deep links and same-tab back links remain literal. */
export function resumeResearchTab(current: string, destination: string, saved: Partial<Record<ResearchTab, string>>): string {
  const target = destination === "/13f" ? "blueprint" : destination === "/stock" ? "lab" : null;
  if (!target || researchTab(current.split("?")[0]!) === target) return destination;
  const remembered = saved[target];
  return remembered && researchTab(remembered.split("?")[0]!) === target ? remembered : destination;
}
