---
name: Complete 13F holdings and non-common securities
description: No rank cap; Miscellaneous contains only non-common securities, with conservative source restoration.
---

Retain every common-share position for every tracked manager, without a top-100 cap. Include all available SEC history, not just ten years, including older text/HTML filings as well as XML. Continue skipping missing quarters. Miscellaneous contains only non-common securities such as warrants, rights, options, preferred stock and debt, not lower-ranked or unresolved common shares.

**Why:** The user explicitly replaced the earlier top-100 policy because it concealed genuine holdings and made history comparisons unnecessarily unavailable.

**How to apply:** Preserve full portfolio totals and individual raw securities. Exclude non-common securities from common-stock actions and strategy picks. Show the same Miscellaneous explanation only where a Miscellaneous row exists. A classified non-common summary is not evidence that common-share history is incomplete.

Do not impose a rolling ten-year limit on discovery, quarter navigation or single-ticker trade history.

**Why:** The user explicitly requested including filings that go further back than ten years, including pre-XML text reports.

**How to apply:** Discover archived submission indexes for all managers. Prioritize recent quarters, then resume older source imports. Legacy reports vary by filer; verify parsed counts/totals before declaring a filing complete, and preserve old data when a format cannot be safely parsed.

Unresolved common shares remain visible under their issuer/CUSIP, even after a definitive ticker no-match. Identity matching must use exact identifiers, never a generic issuer/trust name or a blanket rule about dotted symbols.

**Why:** The user explicitly said “do not consolidate randomly as was done in the rolled back checkpoint.” Generic ETF trust names produced unrelated foreign tickers; legitimate US share-class symbols must not be mistaken for foreign listings.

**How to apply:** Keep unrelated CUSIPs separate even under the same issuer/trust name. A missing ticker is not evidence of a non-common security. Apply verified identities consistently across fund views, summaries and ownership, without dropping values or shares.

Previously truncated aggregate tails cannot be expanded from the cached rows; restore the original SEC filing before treating their common-share coverage as complete.

**Why:** The earlier import discarded constituents, so changing a display limit alone cannot recover positions or prove buys, exits or absence.

**How to apply:** Re-import atomically with a durable completion marker, resume interrupted work and preserve old data on fetch/parse failure. Restore existing linked-entity accessions as well as primary-manager filings. Ticker-matching rate limits must not block storage of complete filings. Keep genuinely incomplete comparisons unknown until source restoration succeeds.

Letter-prefixed identifiers in the CUSIP column are CINS and require OpenFIGI's `ID_CINS`, not `ID_CUSIP`. Retire negative cache results produced with the wrong identifier type, and use the same verified mappings in strategy inputs as in fund views.

**Why:** Wrong-type lookups falsely reported no matches for Ferrari, Spotify, Aptiv and other securities with valid US listings, unnecessarily consolidating them into Miscellaneous.

**How to apply:** Choose identifier type from the exact identifier, retaining US equity filters and ambiguity safeguards. Never replace a foreign ordinary share with a different ADR or trust a guessed ticker merely to complete a strategy.

An exact lookup including unlisted equities can return both a live share and an obsolete when-issued alias, such as Ferrari's RACE and RACE-W. Refine ambiguous results with a listed-only exact lookup rather than arbitrarily selecting or stripping a symbol.

**Why:** Correct CINS lookup alone still left Ferrari falsely unresolved because both aliases were returned.

**How to apply:** Accept only a unique verified listed result; preserve genuine ambiguity. If the refinement fails temporarily, leave it pending for retry rather than consolidating it as definitively unmatched.

Fund position history should combine Alphabet's GOOG and GOOGL holdings, including quarters when the fund switches share classes. This is a history-level aggregation, not a global ticker alias.

**Why:** The user expects continuity with the comparative view rather than false sales and purchases caused by looking at only one Alphabet class. Blanket issuer-name grouping would incorrectly merge unrelated securities or non-equivalent classes such as Berkshire A and B.

**How to apply:** Use explicit verified ticker/CUSIP groups for comparable classes. Aggregate shares and values before computing activity. Keep price data specific to the requested traded symbol and disclose the distinction.

Determine single-ticker history from preserved individual CUSIP records, not an already consolidated display of Miscellaneous.

**Why:** An unrelated unresolved position caused Pershing Square's META absence to become unknown for Q3 2024 and the following comparison. Known target identities allow distinguishing absence from genuinely unidentified retained tails.

**How to apply:** Reuse exact ticker/CUSIP evidence across available filings. An absent current position is “Not Held” even if the preceding quarter is unknown; keep trade changes unknown in that case. Actual stored aggregate tails without constituent identities must remain uncertain, and confirmed exits must still say “Sold out.”

Keep subscription rights separate from common stock before aggregating holdings by issuer. The user wants rights under Miscellaneous, with common shares shown normally.

**Why:** Both can use `SH` and the same issuer name in a 13F. Merging them first can attach the rights' identifier to combined shares, hide the common stock and manufacture false “Not Held” history.

**How to apply:** Use the filed security class and exact CUSIP, preserve rights as separate raw constituents and exclude them from common-stock history. Repair an already merged position by re-reading its original filing, never by guessing how to divide the aggregate. Do not undo deliberate comparable common-share aggregation such as GOOG/GOOGL.
