---
name: Website feedback email policy
description: Public feedback delivery, privacy and retry decisions.
---

Website feedback is available without signing in and goes only to the owner's server-configured inbox through Resend. A visitor's optional email is Reply-To, never From or a delivery recipient.

**Why:** The user requested feedback in their Gmail inbox. A public form must not become an arbitrary email relay or expose their inbox address to visitors.

**How to apply:** Keep sender and recipient server-side. Send plain text, exclude authentication parameters from page context, retain drafts on failure/cancel and reuse an idempotency key only for an unchanged payload. Do not report success unless the provider accepts the send. Keep request content and addresses out of logs.

The initial sender is Resend's testing sender, intentionally limited to the Resend account owner's email. Sending through a custom domain requires domain verification and a configured sender; send-only connector permissions are sufficient.

**Why:** This enables owner-only feedback delivery without granting mailbox or domain-management access. Do not broaden connector permissions merely to list domains.

**How to apply:** Treat provider rejection as a real failure rather than silently switching sender. Basic abuse controls are process-local, not a durable quota guarantee across restarts or multiple server instances.
