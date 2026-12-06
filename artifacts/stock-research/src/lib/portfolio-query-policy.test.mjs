import { test } from "node:test";
import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { portfolioQueryOptions, portfolioRefreshAt } from "./portfolio-query-policy.ts";

test("quarterly, six-month and annual schedules use the server's actual next action", () => {
  const updated = Date.parse("2026-12-01T12:00:00Z");
  for (const nextRebalanceDate of ["2027-03-01", "2027-06-01", "2027-12-01"]) {
    assert.equal(portfolioRefreshAt({ nextRebalanceDate }, updated),
      Date.parse(`${nextRebalanceDate}T05:00:00Z`));
  }
});

test("Magic Formula refreshes at the next cohort action, not an assumed interval", () => {
  assert.equal(portfolioRefreshAt({
    cohorts: [{ nextDate: "2027-10-27" }, { nextDate: "2027-01-27" }],
  }, Date.parse("2026-12-01T12:00:00Z")), Date.parse("2027-01-27T05:00:00Z"));
});

test("pending work and overdue schedules retry without a tight request loop", () => {
  const updated = Date.parse("2026-12-01T12:00:00Z");
  assert.equal(portfolioRefreshAt({ status: "pending" }, updated), updated + 60_000);
  assert.equal(portfolioRefreshAt({ nextRebalanceDate: "2026-11-01" }, updated), updated + 3_600_000);
  assert.equal(portfolioRefreshAt(undefined, updated), null);
  assert.equal(portfolioRefreshAt({ nextRebalanceDate: "invalid" }, updated), null);
});

test("tab remounts and disabled-to-enabled switches reuse data; explicit Refresh still fetches", async () => {
  const client = new QueryClient();
  let requests = 0;
  const options = {
    ...portfolioQueryOptions,
    queryKey: ["portfolio-test"],
    queryFn: async () => ({ nextRebalanceDate: "2027-03-01", request: ++requests }),
  };
  try {
    await client.fetchQuery(options);
    const observer = new QueryObserver(client, { ...options, enabled: false });
    let stop = observer.subscribe(() => {});
    observer.setOptions({ ...options, enabled: true });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(requests, 1);
    stop();
    stop = observer.subscribe(() => {});
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(requests, 1);
    assert.equal(observer.getCurrentResult().data.request, 1);
    await observer.refetch();
    assert.equal(requests, 2);
    stop();
  } finally {
    client.clear();
  }
});
