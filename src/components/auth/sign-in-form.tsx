"use client";

import { useActionState } from "react";
import { Input, CALLOUT_CRITICAL } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { AuthLink } from "@/components/auth/auth-card";
import { cn } from "@/lib/utils";

export type SignInState = { error: string; email: string } | null;

/**
 * The email and password form. A failed sign-in comes back as a message with the email that was typed, so only the
 * password needs entering again; success leaves the page from the server. `initialError` is a message the address bar
 * brought (an expired link, say), shown until the first try.
 */
export function SignInForm({ action, initialError }: { action: (prev: SignInState, form: FormData) => Promise<SignInState>; initialError?: string | null }) {
  const [state, formAction] = useActionState(action, null);
  const error = state ? state.error : initialError;
  return (
    <>
      {error && <p role="alert" className={cn("glass mt-3 !rounded-xl px-3 py-2 text-xs", CALLOUT_CRITICAL)}>{error}</p>}
      <form action={formAction} className="mt-5 space-y-2">
        {/* Keyed on the returned email so the form's reset after each try puts the typed email back. */}
        <Input key={state?.email ?? ""} name="email" type="email" aria-label="Email" placeholder="Email" autoComplete="username" defaultValue={state?.email ?? ""} required />
        <Input name="password" type="password" aria-label="Password" placeholder="Password" autoComplete="current-password" required autoFocus={!!state} />
        <SubmitButton variant="primary" className="w-full" pendingText="Signing in…">Sign in</SubmitButton>
        <p className="flex items-center justify-between pt-1 text-xs text-slate-500">
          <AuthLink href="/forgot-password">Forgot password?</AuthLink>
          <span>New here? <AuthLink href="/signup">Create an account</AuthLink></span>
        </p>
      </form>
    </>
  );
}
