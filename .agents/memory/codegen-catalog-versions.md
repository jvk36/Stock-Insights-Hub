---
name: Codegen version inference with catalogs
description: Why code generators need explicit framework versions when dependencies use pnpm catalogs.
---

Set the framework target explicitly when a code generator cannot resolve pnpm catalog dependency versions.

**Why:** Orval's automatic React Query version detection fell back to v4 despite this application using v5 through a catalog entry. Regeneration can otherwise silently change hook signatures during dependency upgrades.

**How to apply:** Keep the generator target aligned with the application's actual framework major, and typecheck regenerated consumers after security or codegen upgrades.
