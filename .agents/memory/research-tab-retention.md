---
name: Research main-tab retention
description: Scope of retained research pages and the distinction between tab resumption and explicit navigation.
---

Hedge Fund Blueprint and Risk & Returns Lab should resume the last page and preserve in-page research inputs when switching main tabs within the same browser session.

**Why:** The user requested retained pages, and restoring only the URL would still discard draft portfolio inputs, table sorts and quarter selections.

**How to apply:** Retain these visited pages with their own routing context rather than remounting them when another main tab is selected. Only bare main-tab navigation from another section resumes the remembered destination. Explicit ticker/fund deep links and same-section back-to-root links remain literal; do not implement cached redirects for direct visits. Retained hidden pages must not overwrite the visible page's title or metadata.

Changing the ticker inside Risk & Returns Lab should retain the selected sub-sub-tab, including Board & Leadership and individual valuation models.

**Why:** The user explicitly requested retaining the current research tool while comparing different tickers. This differs from an external ticker link, which should still open its explicit destination.

**How to apply:** Keep tool selection in navigation state that survives ticker changes and component remounts; do not force Overview on an internal ticker submission.
