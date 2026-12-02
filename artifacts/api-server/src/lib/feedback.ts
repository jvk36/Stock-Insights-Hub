import { createHash } from "node:crypto";
import type { FeedbackInput } from "@workspace/api-zod";

export type FeedbackSettings = { from: string; to: string };
export type FeedbackEmail = { from: string; to: string[]; subject: string; text: string; reply_to?: string };
const PAGE_KEYS = new Set(["lab", "tab", "view", "history", "performance", "risk", "portfolio"]);

export function feedbackPage(page: string): string {
  const url = new URL(page, "https://feedback.invalid");
  const query = new URLSearchParams();
  for (const [key, value] of url.searchParams) {
    if (PAGE_KEYS.has(key) && /^[A-Za-z0-9_. -]{1,80}$/.test(value)) query.append(key, value);
  }
  return `${url.pathname}${query.size ? `?${query}` : ""}`;
}

/** Plain text only; visitor content never controls recipients or From headers. */
export function feedbackEmail(input: FeedbackInput, settings: FeedbackSettings): FeedbackEmail {
  return {
    from: settings.from,
    to: [settings.to],
    subject: `[DIY Absolute Returns feedback] ${input.category}`,
    text: [
      "Website feedback",
      `Category: ${input.category}`,
      `Page: ${feedbackPage(input.page)}`,
      `Reply email: ${input.replyEmail || "Not provided"}`,
      "",
      input.message,
    ].join("\n"),
    ...(input.replyEmail ? { reply_to: input.replyEmail } : {}),
  };
}

/** Conservative, process-local abuse controls; Resend also enforces its quota.
 * Keys are hashed; IP addresses and feedback content are never stored here. */
export function createFeedbackLimiter(now = Date.now) {
  const visitors = new Map<string, { start: number; count: number }>();
  let day = "", dailyCount = 0;
  return (ip: string): { allowed: boolean; retryAfter: number } => {
    const time = now();
    const date = new Date(time).toISOString().slice(0, 10);
    if (date !== day) { day = date; dailyCount = 0; }
    const windowMs = 15 * 60_000;
    for (const [key, value] of visitors) if (time - value.start >= windowMs) visitors.delete(key);
    const key = createHash("sha256").update(ip).digest("hex");
    const visitor = visitors.get(key);
    if (visitor && visitor.count >= 5) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((visitor.start + windowMs - time) / 1000)) };
    }
    if (dailyCount >= 80 || visitors.size >= 10_000) {
      const nextDay = Date.parse(`${date}T00:00:00Z`) + 86400000;
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((nextDay - time) / 1000)) };
    }
    visitors.set(key, { start: visitor?.start ?? time, count: (visitor?.count ?? 0) + 1 });
    dailyCount++;
    return { allowed: true, retryAfter: 0 };
  };
}
