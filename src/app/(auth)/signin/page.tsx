import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseConfigured, supabaseServer } from "@/lib/supabase/server";
import { DEV_COOKIE } from "@/server/auth";
import { parseRole } from "@/server/auth/rbac";
import { devLoginEnabled } from "@/server/env";
import { Button, Card, Input, Select } from "@/components/ui/primitives";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { HashSession } from "@/components/auth/hash-session";
import { BizMark, BrandLogo } from "@/components/brand/brand-logo";
import { safeCallbackUrl } from "@/lib/safe-redirect";
import { SignInForm, type SignInState } from "@/components/auth/sign-in-form";
import { isSignInProblem, signInProblem, SIGN_IN_MESSAGES } from "@/lib/sign-in-errors";
import { isDatabaseUnreachable } from "@/lib/service-errors";
import { logAuthError } from "@/server/auth/log";
import { db } from "@/server/db";

export default async function SignIn({ searchParams }: { searchParams: Promise<{ callbackUrl?: string; error?: string }> }) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl, "/");

  /** Answers a failed try with its cause and the typed email (never the password); success goes on to the page asked for. */
  async function login(_prev: SignInState, form: FormData): Promise<SignInState> {
    "use server";
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const fail = (problem: keyof typeof SIGN_IN_MESSAGES): SignInState => ({ error: SIGN_IN_MESSAGES[problem], email });
    if (!supabaseConfigured()) return fail("config");
    const sb = await supabaseServer();
    const result = await sb.auth.signInWithPassword({ email, password }).catch(() => null);
    if (!result) return fail("service");
    if (result.error) {
      logAuthError("sign-in", result.error);
      return fail(signInProblem(result.error));
    }
    // A person switched off in Settings would otherwise be sent straight back here with no reason given.
    try {
      const profile = await db.appUser.findUnique({ where: { id: result.data.user.id }, select: { active: true } });
      if (profile && !profile.active) {
        await sb.auth.signOut();
        return fail("inactive");
      }
    } catch (e) {
      // Database out of reach: carry on, and the next page explains the outage.
      if (!isDatabaseUnreachable(e)) throw e;
    }
    redirect(callbackUrl);
  }

  async function dev(form: FormData) {
    "use server";
    if (!devLoginEnabled()) return;
    const email = String(form.get("email") ?? "").toLowerCase();
    const role = parseRole(form.get("role"));
    const devClient = String(form.get("clientId") ?? "").trim().replace(/[^A-Za-z0-9_-]/g, "");
    if (!email.endsWith("@bizgroup.ae") || !role) redirect("/signin?error=invalid");
    (await cookies()).set(DEV_COOKIE, encodeURIComponent(`${email}|${role}|${role === "CLIENT" ? devClient : ""}`), { httpOnly: true, sameSite: "lax", path: "/" });
    redirect(role === "CLIENT" ? "/qbr" : callbackUrl);
  }

  // Messages other pages send here in the address bar; only known ones are shown.
  const initialError = sp.error ? SIGN_IN_MESSAGES[isSignInProblem(sp.error) ? sp.error : "invalid"] : null;

  return (
    <main className="relative flex min-h-screen items-center justify-center p-4">
      <ThemeToggle className="absolute right-4 top-4" />
      <Card className="w-full max-w-sm p-7">
        <BrandLogo size={64} />
        <h1 className="mt-4 text-xl font-bold tracking-tight">Biz Customer Intelligence</h1>
        <p className="mt-1 text-sm text-slate-500">Sign in with your account.</p>
        <HashSession passive />
        <SignInForm action={login} initialError={initialError} />
        {devLoginEnabled() && (
          <form action={dev} className="mt-6 space-y-2 border-t hairline pt-4">
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Development login (disabled in production)</p>
            <Input name="email" type="email" aria-label="Dev email" defaultValue="dev.admin@bizgroup.ae" required />
            <Select name="role" aria-label="Role" defaultValue="ADMIN" className="w-full">
              <option value="ADMIN">Admin</option><option value="MEMBER">Member</option><option value="CLIENT">Client (external QBR)</option>
            </Select>
            <Input name="clientId" aria-label="Client ID for the Client role" placeholder="Client ID (Client role only)" defaultValue="c_001" />
            <Button variant="dark" className="w-full">Sign in (dev)</Button>
          </form>
        )}
        <p className="mt-6 flex items-center gap-2 border-t hairline pt-4 text-[11px] text-slate-500"><BizMark />A Biz Group dashboard for Axonify</p>
      </Card>
    </main>
  );
}
