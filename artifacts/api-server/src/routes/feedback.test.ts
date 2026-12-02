import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import { createFeedbackRouter } from "./feedback";
import { createFeedbackLimiter, feedbackEmail, feedbackPage, type FeedbackEmail } from "../lib/feedback";

const input = () => ({
  message: "Please add more detail to the quarterly holdings table.",
  category: "Suggestion" as const,
  page: "/13f/pershing-square?history=SEG",
  submissionId: randomUUID(),
});
const settings = () => ({ from: "Feedback <feedback@example.com>", to: "owner@example.com" });
type Options = Parameters<typeof createFeedbackRouter>[0];
async function withServer(options: Options, run: (url: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use(createFeedbackRouter({
    settings,
    trusted: origin => origin === "https://feedback.test",
    ...options,
  }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}/feedback`); }
  finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}
const post = (url: string, body: unknown, headers: Record<string, string> = {}) => fetch(url, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: "https://feedback.test", ...headers },
  body: JSON.stringify(body),
});

test("anonymous feedback sends only to the configured recipient and trims input", async () => {
  const mails: FeedbackEmail[] = [], ids: string[] = [];
  await withServer({ send: async (mail, id) => { mails.push(mail); ids.push(id); return true; } }, async url => {
    const body = { ...input(), message: "  A detailed suggestion from a reader.  ", replyEmail: " reader@example.com ",
      to: ["attacker@example.com"], from: "attacker@example.com" };
    const response = await post(url, body);
    assert.equal(response.status, 202);
    assert.deepEqual(await response.json(), { accepted: true });
    assert.deepEqual(mails[0].to, ["owner@example.com"]);
    assert.equal(mails[0].from, settings().from);
    assert.equal(mails[0].reply_to, "reader@example.com");
    assert.equal(mails[0].text.endsWith("A detailed suggestion from a reader."), true);
    assert.equal(ids[0], body.submissionId);
  });
});

test("page context strips authentication parameters, hashes and unknown query values", () => {
  assert.equal(feedbackPage("/stock/META?lab=portfolio&token=secret&redirect_url=https://elsewhere.test&portfolio=analyzer#secret"),
    "/stock/META?lab=portfolio&portfolio=analyzer");
  assert.equal(feedbackPage("/stock?lab=user%40example.com"), "/stock");
  const mail = feedbackEmail(input(), settings());
  assert.equal("html" in mail, false);
  assert.equal("reply_to" in mail, false);
});

test("malformed and whitespace-only feedback never reaches the mail service", async () => {
  let sends = 0;
  await withServer({ send: async () => { sends++; return true; } }, async url => {
    for (const bad of [
      { message: "           " }, { message: "a".repeat(5001) }, { replyEmail: "invalid" },
      { replyEmail: "user@example.com\r\nBcc:other@example.com" }, { category: "Spam\r\nBcc:anyone" },
      { page: "https://elsewhere.test" }, { page: "//elsewhere.test" }, { submissionId: "not-a-uuid" },
    ]) {
      const response = await post(url, { ...input(), ...bad });
      assert.equal(response.status, 400);
    }
    assert.equal(sends, 0);
  });
});

test("untrusted and missing origins are rejected; the honeypot acknowledges without emailing", async () => {
  let sends = 0;
  await withServer({ send: async () => { sends++; return true; } }, async url => {
    assert.equal((await post(url, input(), { Origin: "https://elsewhere.test" })).status, 403);
    assert.equal((await post(url, input(), { Origin: "" })).status, 403);
    assert.equal((await post(url, { ...input(), website: "https://bot.test" })).status, 202);
    assert.equal(sends, 0);
  });
});

test("failed delivery is never acknowledged as success and retry keeps its idempotency key", async () => {
  const ids: string[] = [];
  let fail = true;
  await withServer({ send: async (_mail, id) => { ids.push(id); return !fail; } }, async url => {
    const body = input();
    const failed = await post(url, body);
    assert.equal(failed.status, 502);
    assert.match(((await failed.json()) as { error: string }).error, /could not be sent/);
    fail = false;
    assert.equal((await post(url, body)).status, 202);
    assert.deepEqual(ids, [body.submissionId, body.submissionId]);
  });
});

test("missing configuration and connector exceptions return safe errors", async () => {
  await withServer({ settings: () => ({ from: "", to: "" }), send: async () => { throw new Error("must not send"); } }, async url => {
    assert.equal((await post(url, input())).status, 503);
  });
  await withServer({ send: async () => { throw new Error("private credential error"); } }, async url => {
    const response = await post(url, input());
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /private credential/);
  });
});

test("per-visitor rate limits use only the nearest forwarded hop", async () => {
  let sends = 0;
  await withServer({ send: async () => { sends++; return true; } }, async url => {
    for (let i = 0; i < 5; i++) {
      assert.equal((await post(url, input(), { "X-Forwarded-For": `198.51.100.${i}, 192.0.2.1` })).status, 202);
    }
    const blocked = await post(url, input(), { "X-Forwarded-For": "198.51.100.99, 192.0.2.1" });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);
    assert.equal(sends, 5);
  });
});

test("visitor windows expire and the process-wide daily budget is bounded", () => {
  let now = Date.parse("2026-12-03T10:00:00Z");
  const limit = createFeedbackLimiter(() => now);
  for (let i = 0; i < 5; i++) assert.equal(limit("visitor").allowed, true);
  assert.equal(limit("visitor").allowed, false);
  now += 15 * 60_000;
  assert.equal(limit("visitor").allowed, true);
  for (let i = 0; i < 74; i++) assert.equal(limit(`visitor-${i}`).allowed, true);
  assert.equal(limit("new-visitor").allowed, false);
  now += 86400000;
  assert.equal(limit("new-visitor").allowed, true);
});
