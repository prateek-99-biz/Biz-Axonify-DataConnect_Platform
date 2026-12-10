import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { requirePermission, toResponse } from "@/server/auth/guard";
import { siteUrl } from "@/server/site-url";
import { runSync } from "@/server/sync";
import { withGoogleToken } from "@/server/google/user-token";
import {
  BIGQUERY_SCOPE, CALLBACK_PATH, COOKIE_NAME, COOKIE_PATH, decodePending, oauthState, resultPath, REVOKE_ENDPOINT, TOKEN_ENDPOINT,
} from "@/server/google/oauth";
import type { RefreshResult } from "@/lib/refresh-results";

// The sync runs inside this request and takes about a minute.
export const maxDuration = 300;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Refresh Data, step 2: Google sends the admin back here with a one-time code. The code becomes a one-hour token, the
 * sync runs as that person, the token is revoked, and they land back on the page they started from with the result.
 */
export async function GET(req: NextRequest) {
  let user;
  try {
    user = await requirePermission("sync:run");
  } catch (e) {
    return toResponse(e);
  }
  const base = await siteUrl();
  const pending = decodePending(req.cookies.get(COOKIE_NAME)?.value);
  const back = (result: RefreshResult, clients?: number) => {
    const res = NextResponse.redirect(new URL(resultPath(pending?.next ?? "/", result, clients), base));
    res.cookies.set(COOKIE_NAME, "", { path: COOKIE_PATH, maxAge: 0 });
    return res;
  };

  const q = req.nextUrl.searchParams;
  if (!pending || !same(q.get("state") ?? "", pending.state)) return back("expired");
  if (q.get("error")) return back("cancelled");
  const code = q.get("code");
  const cfg = oauthState();
  if (!code) return back("google");
  if (cfg.kind !== "ready") return back("unconfigured");

  const tokenRes = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, code_verifier: pending.verifier, client_id: cfg.config.clientId, client_secret: cfg.config.clientSecret,
      redirect_uri: `${base}${CALLBACK_PATH}`, grant_type: "authorization_code",
    }),
  }).catch(() => null);
  const token = tokenRes ? ((await tokenRes.json().catch(() => ({}))) as { access_token?: string; scope?: string; error?: string }) : {};
  if (!tokenRes?.ok || !token.access_token) {
    // Google's error code only (such as redirect_uri_mismatch); never the code or the token.
    console.error("Google sign-in for refresh failed:", tokenRes?.status ?? "network", token.error ?? "");
    return back("google");
  }
  const accessToken = token.access_token;
  const revoke = () => fetch(REVOKE_ENDPOINT, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: accessToken }) }).catch(() => null);
  if (!token.scope?.split(" ").includes(BIGQUERY_SCOPE)) {
    await revoke();
    return back("scope");
  }

  try {
    const result = await withGoogleToken(accessToken, () => runSync(`${user.email} (Google sign-in)`));
    if (result.ok) revalidatePath("/", "layout");
    return back(result.ok ? "ok" : result.kind, result.ok ? result.clients : undefined);
  } catch (e) {
    console.error("Refresh with Google sign-in failed:", e instanceof Error ? e.message : e);
    return back("error");
  } finally {
    await revoke();
  }
}
