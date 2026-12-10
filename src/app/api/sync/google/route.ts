import { NextResponse, type NextRequest } from "next/server";
import { requirePermission, toResponse } from "@/server/auth/guard";
import { getEnv } from "@/server/env";
import { siteUrl } from "@/server/site-url";
import { authUrl, CALLBACK_PATH, COOKIE_NAME, COOKIE_PATH, encodePending, newLoginSecrets, oauthState, resultPath, safeNext } from "@/server/google/oauth";

/** Refresh Data, step 1: sends the admin to Google's sign-in page. Step 2 is ./callback. */
export async function GET(req: NextRequest) {
  try {
    await requirePermission("sync:run");
  } catch (e) {
    return toResponse(e);
  }
  const base = await siteUrl();
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const cfg = oauthState();
  if (cfg.kind !== "ready") return NextResponse.redirect(new URL(resultPath(next, "unconfigured"), base));
  if (getEnv().DATA_ADAPTER === "mock") return NextResponse.redirect(new URL(resultPath(next, "unavailable"), base));

  const { state, verifier, challenge } = newLoginSecrets();
  const res = NextResponse.redirect(authUrl({ clientId: cfg.config.clientId, redirectUri: `${base}${CALLBACK_PATH}`, state, challenge }));
  res.cookies.set(COOKIE_NAME, encodePending({ state, verifier, next }), {
    httpOnly: true, secure: base.startsWith("https://"), sameSite: "lax", path: COOKIE_PATH, maxAge: 600,
  });
  return res;
}
