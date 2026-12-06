---
name: Portfolio price refresh
description: Why Momentum and Lazy separate intraday display marks from completed-session trading and wake refreshes on reads.
---

Momentum and Lazy intraday valuations are display marks, not rebalance executions or completed accounting sessions.

**Why:** Fresh quotes should update portfolio values without changing inception prices, holdings or quarterly schedules. Mixing an intraday post-split price with an unadjusted share count would misstate value.

**How to apply:** Require fresh quotes for every holding and complete prior-session accounting. Defer an intraday mark if a held security has an unbooked split or dividend; let the complete close book it exactly once. A later close must replace that day's provisional mark.

Do not rely on a server background interval alone to keep portfolios current.

**Why:** The published app uses autoscaling and may be idle between visits. Also, a recovered data feed must clear an earlier error rather than leaving a warning indefinitely.

**How to apply:** Portfolio reads should join a deduplicated, freshness-limited refresh before reading a consistent saved response, preserving stored values if the provider fails. Recompute transient warnings on each refresh.

Browser navigation should reuse cached Algo-Portfolios snapshots until the strategy's next scheduled action, rather than refreshing on every tab selection or polling live prices.

**Why:** The user explicitly requested eliminating repeated database lookups and navigation delays, fetching again only when portfolios need their scheduled refresh. This supersedes automatic five-minute browser price polling, not server-side accounting or price correctness when a refresh is requested.

**How to apply:** Use the server-provided next action dates, including Magic Formula cohort dates, rather than assuming one common interval. Preserve manual Refresh for current prices and disclose that displayed snapshots are cached. Pending work may retry until ready; failed or overdue actions must back off.
