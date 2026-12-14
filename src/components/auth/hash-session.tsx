"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";
import { AuthLink } from "@/components/auth/auth-card";

/**
 * Some Supabase email links bring the session in the address after the "#", which the server cannot see. This reads it
 * and signs the person in.
 *
 * On the set-password page it then reloads the page, and with no usable link it says the link has expired.
 * With `passive` (the sign-in page) it stays invisible unless the address carries a link, and then sends invited and
 * password-reset people on to choose their password. With `forward` (the link page, where such links now land) it says
 * it is checking, then sends the person on: to choose a password after an invitation or reset, otherwise to `forward`.
 */
export function HashSession({ passive = false, forward }: { passive?: boolean; forward?: string }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "expired" | "none">(passive ? "none" : "checking");

  useEffect(() => {
    const p = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const access = p.get("access_token");
    const refresh = p.get("refresh_token");
    if (!access || !refresh) {
      // Supabase reports a used or expired link as "#error=...".
      setState(p.get("error") || !passive ? "expired" : "none");
      return;
    }
    setState("checking");
    const type = p.get("type");
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    sb.auth.setSession({ access_token: access, refresh_token: refresh }).then(({ error }) => {
      if (error) { setState("expired"); return; }
      if (passive || forward !== undefined) { window.location.replace(type === "invite" || type === "recovery" ? "/set-password" : (forward ?? "/")); return; }
      history.replaceState(null, "", window.location.pathname);
      router.refresh();
    });
  }, [router, passive, forward]);

  if (state === "none") return null;
  return state === "expired"
    ? <LinkFailed />
    : <p role="status" className="mt-4 text-sm text-slate-500">Checking your link…</p>;
}

/** Shown when a link cannot be used. A sign-up link may well have confirmed the address before failing, so signing in comes first. */
export function LinkFailed() {
  return (
    <div role="alert" className="mt-4 space-y-2 text-sm text-slate-600">
      <p>This link has expired, was already used, or was opened in a different browser from the one that asked for it.</p>
      <p>If it was confirming your email, your address may already be confirmed: <AuthLink href="/signin">sign in</AuthLink>. For an invitation or a password reset, <AuthLink href="/forgot-password">request a new link</AuthLink>.</p>
    </div>
  );
}
