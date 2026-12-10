import { describe, expect, it } from "vitest";
import { isRefreshResult } from "@/lib/refresh-results";
import { authUrl, BIGQUERY_SCOPE, challengeFor, decodePending, encodePending, newLoginSecrets, oauthState, refreshMode, resultPath, safeNext } from "./oauth";

const FED = { GCP_PROJECT_NUMBER: "1", GCP_WORKLOAD_IDENTITY_POOL_ID: "p", GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID: "v", GCP_SERVICE_ACCOUNT_EMAIL: "s@x" };
const OAUTH = { GOOGLE_OAUTH_CLIENT_ID: "id.apps.googleusercontent.com", GOOGLE_OAUTH_CLIENT_SECRET: "secret" };

describe("Google sign-in settings", () => {
  it("are off, half set or ready", () => {
    expect(oauthState({})).toEqual({ kind: "off" });
    expect(oauthState({ GOOGLE_OAUTH_CLIENT_ID: "x" })).toEqual({ kind: "partial", missing: ["GOOGLE_OAUTH_CLIENT_SECRET"] });
    expect(oauthState({ ...OAUTH, GOOGLE_OAUTH_CLIENT_ID: "  " })).toEqual({ kind: "partial", missing: ["GOOGLE_OAUTH_CLIENT_ID"] });
    expect(oauthState(OAUTH).kind).toBe("ready");
  });
  it("pick the refresh mode: service identity, then the admin's sign-in, then the machine's login", () => {
    expect(refreshMode({})).toBe("machine");
    expect(refreshMode(OAUTH)).toBe("sign-in");
    expect(refreshMode({ ...OAUTH, ...FED })).toBe("federation");
  });
});

describe("the trip to Google", () => {
  it("asks only for BigQuery, with PKCE, no refresh token and an account picker", () => {
    const s = newLoginSecrets();
    const url = new URL(authUrl({ clientId: "cid", redirectUri: "https://site/api/sync/google/callback", state: s.state, challenge: s.challenge }));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "cid", redirect_uri: "https://site/api/sync/google/callback", response_type: "code", scope: BIGQUERY_SCOPE,
      state: s.state, code_challenge: s.challenge, code_challenge_method: "S256", access_type: "online", prompt: "select_account",
    });
  });
  it("makes fresh secrets every time, with the challenge derived from the verifier", async () => {
    const a = newLoginSecrets(), b = newLoginSecrets();
    expect(a.state).not.toBe(b.state);
    expect(a.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.challenge).toBe(challengeFor(a.verifier));
    // Checked against Web Crypto, a separate SHA-256 implementation.
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(a.verifier)));
    expect(a.challenge).toBe(Buffer.from(digest).toString("base64url"));
  });
  it("only ever returns to a page on this site", () => {
    expect(safeNext("/renewals?period=2026-Q4")).toBe("/renewals?period=2026-Q4");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("/api/sync")).toBe("/");
    expect(safeNext(null)).toBe("/");
    expect(safeNext("/portfolio?refresh=ok&clients=13&x=1")).toBe("/portfolio?x=1");
  });
  it("round-trips the pending login and rejects anything malformed", () => {
    const p = { state: "s", verifier: "v", next: "/clients" };
    expect(decodePending(encodePending(p))).toEqual(p);
    expect(decodePending(encodePending({ ...p, next: "https://evil.example" }))?.next).toBe("/");
    expect(decodePending("not-base64-json")).toBeNull();
    expect(decodePending(undefined)).toBeNull();
    expect(decodePending(Buffer.from(JSON.stringify({ state: 1 })).toString("base64url"))).toBeNull();
  });
  it("lands back with a known result code only", () => {
    expect(resultPath("/renewals?x=1", "ok", 13)).toBe("/renewals?x=1&refresh=ok&clients=13");
    expect(resultPath("https://evil.example", "cancelled")).toBe("/?refresh=cancelled");
    expect(isRefreshResult("ok")).toBe(true);
    expect(isRefreshResult("toString")).toBe(false);
    expect(isRefreshResult("<script>")).toBe(false);
  });
});
