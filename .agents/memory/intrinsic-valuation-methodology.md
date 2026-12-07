---
name: Intrinsic valuation methodology
description: User-confirmed EPS basis, endpoint growth and loss-making valuation rules for the Premium intrinsic curve.
---

Use trailing-twelve-month EPS, not a single quarter's EPS. Growth is the CAGR between the first and last available plotted EPS points in the selected range, not a rolling three-year CAGR or an average of endpoint CAGRs.

**Why:** The user confirmed TTM initially, then explicitly replaced the three-year growth rule with CAGR between the first and last plotted EPS. They selected this interpretation when asked to distinguish it from averaging two three-year CAGRs.

The latest point averages reported TTM EPS with projected TTM EPS incorporating next quarter's consensus, rather than averaging annual and quarterly numbers. Use that blended EPS for the latest plotted endpoint when available; all nodes share the selected window's growth rate. EPS must also appear on the graph using a separate scale.

**Why:** This preserves the annual earnings basis while applying the clarified first/last plotted EPS rule consistently.

Negative growth with non-negative EPS uses a 15× multiple. Negative EPS (or any node that would produce a negative fair value) must be reported as Incalculable with the reason, rather than displaying a negative fair value.

**Why:** The user initially allowed negative fair values, then explicitly updated the requirement for Intrinsic Valuation, Owner's Earnings, and Residual Income to report Incalculable rather than showing a negative value and indicate why.

Growth used in intrinsic valuation must be capped at 30% regardless of the selected timeframe. Insufficient comparable history must not produce misleading annualized growth.

**Why:** The user flagged UHAL displaying 2087% when historical earnings were missing and explicitly requested a 30% cap independent of timeframe.

Require at least one elapsed year between comparable EPS endpoints before annualizing growth.

**Why:** A handful of recent quarterly observations can create extreme annualized growth without establishing historical growth. Showing unavailable is preferable to implying that the 30% cap makes an insufficient history reliable.

The Overview Earnings Fair Value overlay must be smooth, based on quarterly earnings, and hidden entirely unless earnings cover the historical plotted timeframe. The latest reported TTM remains valid through current sessions until stale; do not require a future earnings observation just to cover today's price.

**Why:** The user requested a smooth curve and no partial-history plot, then flagged META and CSCO disappearing despite available earnings. Strictly requiring a quarter-end observation after today's date suppressed legitimate current-session overlays.

Use explicitly reported TTM EPS to supplement missing quarterly inputs, preserving reconciled listing currency/share units and complete quarterly sums. Do not treat a provider's TTM period as a single quarter.

**Why:** UHAL has reported trailing EPS history even when SEC's standard diluted-EPS concept is absent and the quarterly provider feed is short. Missing growth must not make available EPS disappear. Yahoo's trailing response uses the legitimate `TTM` period type omitted from yahoo-finance2's validation schema, so validate consumed fields locally.

**How to apply:** Preserve other piecewise rules, with growth and resulting high-growth multiples capped at 30. Do not invent signed CAGR: nonpositive starting EPS or negative ending EPS cannot establish conventional growth, but negative-EPS nodes still receive 15×. Describe the curve as an earnings-based reference, not cash-flow valuation or guaranteed reversion. Historical illustrations use retrospective/restated information, not point-in-time backtests. Missing or unreconciled currency/share units remain unavailable, never guessed USD values.
