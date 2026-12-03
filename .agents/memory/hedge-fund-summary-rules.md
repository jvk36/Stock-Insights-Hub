---
name: Hedge Fund Blueprint summary rules
description: User-confirmed individual-position rankings and strict latest-quarter coverage for cross-fund summaries.
---

Biggest Bets and Top Buys (%) rank individual fund positions, not percentages summed across managers. Summary Stats counts distinct managers per security; Summary Portfolio sums the retained market values and normalizes against that retained sum.

**Why:** The user explicitly selected individual fund positions when asked how the two rankings should work. The combined portfolio is a different aggregation, not a substitute for the individual-position leaderboards.

Summaries consider all common-share positions per manager without a rank cap, exclude non-common securities, and include only the latest reported quarter. Managers without data for that quarter are excluded rather than replaced with their older holdings.

**Why:** The user requested latest-quarter-only coverage and later removed the top-100 restriction throughout Hedge Fund Blueprint.

**How to apply:** Keep reporting coverage visible. Quarterly activity requires the adjacent previous quarter. Unrestored legacy aggregate tails remain uncertain, but a known non-common summary must not obscure common-share buys or exits. Flow percentages are share-change estimates valued at the relevant quarter-end, not actual trading cash flows; do not describe them as verified executions.

Ticker-specific ownership drill-downs and summaries use the same complete common-share book. Historical rank-based aggregate tails remain unidentified until source restoration.

**Why:** Omitting smaller positions would incorrectly imply that a fund does not hold the selected ticker.

**How to apply:** Pagination or Load more may limit initial rendering, never the available securities or calculated totals. Keep latest-quarter-only coverage and adjacent-quarter comparisons. Separate current holders from confirmed exits and genuinely unknown prior positions.
