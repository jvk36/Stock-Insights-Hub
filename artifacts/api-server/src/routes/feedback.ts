import { Router, type IRouter } from "express";
import { isIP } from "node:net";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { SubmitFeedbackBody, SubmitFeedbackResponse } from "@workspace/api-zod";
import { createFeedbackLimiter, feedbackEmail, type FeedbackEmail, type FeedbackSettings } from "../lib/feedback";
import { isTrustedOrigin } from "../lib/trusted-origins";
import { logger } from "../lib/logger";

type Options = {
  send?: (email: FeedbackEmail, id: string) => Promise<boolean>;
  settings?: () => FeedbackSettings;
  trusted?: (origin: string | undefined) => boolean;
  limit?: ReturnType<typeof createFeedbackLimiter>;
};

async function sendFeedback(email: FeedbackEmail, id: string): Promise<boolean> {
  const resend = new ReplitConnectors().createProxyFetch("resend");
  const response = await resend("/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": `feedback/${id}` },
    body: JSON.stringify(email),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    logger.warn({ providerStatus: response.status }, "Feedback email was not accepted by the provider");
    return false;
  }
  const receipt = await response.json() as { id?: unknown };
  return typeof receipt.id === "string" && receipt.id.length > 0;
}

export function createFeedbackRouter(options: Options = {}): IRouter {
  const router = Router();
  const limit = options.limit ?? createFeedbackLimiter();
  const send = options.send ?? sendFeedback;
  const trusted = options.trusted ?? isTrustedOrigin;
  const settings = options.settings ?? (() => ({ to: process.env.FEEDBACK_TO ?? "", from: process.env.FEEDBACK_FROM ?? "" }));
  router.post("/feedback", async (req, res): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    if (!trusted(req.get("origin"))) {
      res.status(403).json({ error: "Please submit feedback from this website." }); return;
    }
    if (!req.is("application/json")) {
      res.status(400).json({ error: "Feedback must be sent as JSON." }); return;
    }
    const raw = req.body;
    const parsed = SubmitFeedbackBody.safeParse({
      ...raw,
      message: typeof raw?.message === "string" ? raw.message.trim() : raw?.message,
      replyEmail: typeof raw?.replyEmail === "string" ? raw.replyEmail.trim() || undefined : raw?.replyEmail,
    });
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a message of 10–5,000 characters and a valid reply email, if provided." }); return;
    }
    const input = parsed.data;
    if (input.website?.trim()) {
      // Honeypot: acknowledge automated submissions without sending any mail.
      res.status(202).json(SubmitFeedbackResponse.parse({ accepted: true })); return;
    }
    const config = settings();
    if (!config.to || !config.from || /[\r\n]/.test(config.to + config.from)) {
      res.status(503).json({ error: "Feedback email is not configured yet. Please try again later." }); return;
    }
    // Replit appends the client at the nearest X-Forwarded-For hop. Trust only
    // that hop (equivalent to Express trust proxy=1), never the caller's first.
    const forwarded = req.get("x-forwarded-for")?.split(",").at(-1)?.trim();
    const ip = forwarded && isIP(forwarded) ? forwarded : req.socket.remoteAddress ?? "unknown";
    const allowance = limit(ip);
    if (!allowance.allowed) {
      res.setHeader("Retry-After", allowance.retryAfter);
      res.status(429).json({ error: "Too many feedback submissions. Please keep your message and try again later." }); return;
    }
    try {
      if (!await send(feedbackEmail(input, config), input.submissionId)) {
        res.status(502).json({ error: "Your feedback could not be sent. Your message is preserved; please try again later." }); return;
      }
      res.status(202).json(SubmitFeedbackResponse.parse({ accepted: true }));
    } catch {
      // Never log visitor messages, email addresses or connector error bodies.
      logger.warn("Feedback delivery is temporarily unavailable");
      res.status(502).json({ error: "Your feedback could not be sent. Your message is preserved; please try again later." });
    }
  });
  return router;
}

export default createFeedbackRouter();
