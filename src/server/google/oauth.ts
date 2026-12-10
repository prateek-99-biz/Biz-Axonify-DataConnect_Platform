/**
 * Refreshing with the admin's own Google account: Refresh Data sends them to Google's sign-in page, Google sends them
 * back with a one-time code, the server swaps it for a one-hour token and runs the sync as that person. The token is
 * never stored and is revoked as soon as the sync ends. Kept free of server imports so it can be unit tested and read
 * by the Settings page.
 */
import { createHash, randomBytes } from "node:crypto";
import { federationState } from "./federation";
import type { RefreshResult } from "@/lib/refresh-results";

/** BigQuery's own scope. Google still caps it at what the account may already do; the sync only runs read queries. */
export const BIGQUERY_SCOPE = "https://www.googleapis.com/auth/bigquery";
export const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";

export const CALLBACK_PATH = "/api/sync/google/callback";
export const COOKIE_NAME = "google_refresh";
export const COOKIE_PATH = "/api/sync/google";

const NAMES = { clientId: "GOOGLE_OAUTH_CLIENT_ID", clientSecret: "GOOGLE_OAUTH_CLIENT_SECRET" } as const;

export interface OAuthConfig { clientId: string; clientSecret: string }
export type OAuthState = { kind: "off" } | { kind: "partial"; missing: string[] } | { kind: "ready"; config: OAuthConfig };

export function oauthState(env: Record<string, string | undefined> = process.env): OAuthState {
  const clientId = env[NAMES.clientId]?.trim() ?? "";
  const clientSecret = env[NAMES.clientSecret]?.trim() ?? "";
  const missing: string[] = [];
  if (!clientId) missing.push(NAMES.clientId);
  if (!clientSecret) missing.push(NAMES.clientSecret);
  if (missing.length === 2) return { kind: "off" };
  if (missing.length) return { kind: "partial", missing };
  return { kind: "ready", config: { clientId, clientSecret } };
}

/**
 * How Refresh Data signs in to Google. A service identity (Workload Identity Federation) wins when it is set up, since it
 * needs nobody; then the admin's own sign-in; otherwise the machine's stored login (the laptop).
 */
export type RefreshMode = "federation" | "sign-in" | "machine";
export function refreshMode(env: Record<string, string | undefined> = process.env): RefreshMode {
  if (federationState(env).kind === "ready") return "federation";
  if (oauthState(env).kind === "ready") return "sign-in";
  return "machine";
}

/** A random value and its SHA-256, both base64url: the state that ties the return trip to this browser, and PKCE. */
export function newLoginSecrets() {
  const verifier = randomBytes(32).toString("base64url");
  return { state: randomBytes(24).toString("base64url"), verifier, challenge: challengeFor(verifier) };
}
export const challengeFor = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export function authUrl(p: { clientId: string; redirectUri: string; state: string; challenge: string }): string {
  const q = new URLSearchParams({
    client_id: p.clientId, redirect_uri: p.redirectUri, response_type: "code", scope: BIGQUERY_SCOPE, state: p.state,
    code_challenge: p.challenge, code_challenge_method: "S256",
    // No long-lived refresh token: the site asks again next time.
    access_type: "online", include_granted_scopes: "false", prompt: "select_account",
  });
  return `${AUTH_ENDPOINT}?${q}`;
}

/** Only a path on this site, so the return trip cannot be pointed somewhere else. Old refresh results are dropped. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || next.startsWith("/api/")) return "/";
  const url = new URL(next, "http://x");
  url.searchParams.delete("refresh");
  url.searchParams.delete("clients");
  return `${url.pathname}${url.search}`;
}

/** The trip to Google and back, kept in a short-lived cookie that only this browser sends back. */
export interface PendingLogin { state: string; verifier: string; next: string }
export const encodePending = (p: PendingLogin) => Buffer.from(JSON.stringify(p)).toString("base64url");
export function decodePending(raw: string | undefined): PendingLogin | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    return typeof p?.state === "string" && typeof p?.verifier === "string" && typeof p?.next === "string" ? { ...p, next: safeNext(p.next) } : null;
  } catch {
    return null;
  }
}

/** The address to land on after the trip, with the result code (and the client count when it worked). */
export function resultPath(next: string, result: RefreshResult, clients?: number): string {
  const url = new URL(safeNext(next), "http://x");
  url.searchParams.set("refresh", result);
  if (result === "ok" && clients != null) url.searchParams.set("clients", String(clients));
  return `${url.pathname}${url.search}`;
}
