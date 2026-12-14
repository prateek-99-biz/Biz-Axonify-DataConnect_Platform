import { describe, expect, it } from "vitest";
import { explainSyncFailure, refreshSource } from "./sync-errors";

const missing = 'BigQuery query "clientPeriod" failed: Could not load the default credentials. Browse to https://cloud.google.com/docs/authentication/getting-started for more information.';
const expired = 'BigQuery query "clientPeriod" failed: {"error":"invalid_grant","error_description":"reauth related error (invalid_rapt)","error_uri":"https://support.google.com/a/answer/9368756","error_subtype":"invalid_rapt"}';
const denied = "Access Denied: Project x: User does not have bigquery.jobs.create permission";

describe("refreshSource", () => {
  it("reads where a refresh ran from what the run recorded", () => {
    expect(refreshSource("prateek.mishra@bizgroup.ae (Google sign-in)")).toBe("website");
    expect(refreshSource("scheduler")).toBe("laptop");
    expect(refreshSource("vercel-cron")).toBe("vercel");
    expect(refreshSource("prateek.mishra@bizgroup.ae")).toBe("unknown");
    expect(refreshSource(null)).toBe("unknown");
  });
});

describe("explainSyncFailure", () => {
  it("recognises an expired or missing Google sign-in, in both of the forms it has appeared", () => {
    for (const m of [missing, expired]) expect(explainSyncFailure(m)?.summary, m).toBe("Google sign-in has expired.");
  });

  it("words the sign-in fix for where the refresh ran", () => {
    expect(explainSyncFailure(expired, "website")?.fix).toBe("Press Refresh Data again and sign in with Google.");
    expect(explainSyncFailure(expired, "laptop")?.fix).toMatch(/npm run sync:now/);
    expect(explainSyncFailure(expired, "laptop")?.fix).not.toMatch(/Refresh Data/);
    expect(explainSyncFailure(expired, "vercel")?.fix).toMatch(/DATA_REFRESH\.md/);
    // An older run that only recorded an email could have been either, so it gets both.
    const both = explainSyncFailure(expired)?.fix;
    expect(both).toMatch(/Refresh Data/);
    expect(both).toMatch(/npm run sync:now/);
  });

  it("words the access fix for where the refresh ran", () => {
    expect(explainSyncFailure(denied)?.summary).toMatch(/denied access/);
    expect(explainSyncFailure(denied, "website")?.fix).toMatch(/account chosen at sign-in/);
    expect(explainSyncFailure(denied, "laptop")?.fix).toMatch(/refresh computer/);
  });

  it("recognises connection problems", () => {
    expect(explainSyncFailure("connect ETIMEDOUT 142.250.0.1:443", "website")?.summary).toMatch(/timed out/);
  });

  it("leaves an unknown error alone so it is shown as received", () => {
    expect(explainSyncFailure("Something nobody has seen before", "website")).toBeNull();
  });
});
