/** What the sign-in page says when it fails, by cause, so a wrong password is not reported like an outage. */
export const SIGN_IN_MESSAGES = {
  invalid: "That email and password don't match. Check them, or use Forgot password to set a new one.",
  unconfirmed: "This account's email address isn't confirmed yet. Open the link in the confirmation or invitation email, or ask an administrator to send a new one.",
  tooMany: "Too many sign-in attempts. Wait a few minutes, then try again.",
  service: "The sign-in service can't be reached right now. Try again in a minute.",
  inactive: "Your access to this platform has been switched off. Ask an administrator if you need it back.",
  config: "Sign-in is not set up on this server (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).",
  link: "That link has expired or was already used. Request a new one with Forgot password.",
} as const;
export type SignInProblem = keyof typeof SIGN_IN_MESSAGES;

/** Reads Supabase Auth's error: its code where it gives one, else its HTTP status. Unknown failures read as a wrong password. */
export function signInProblem(error: { code?: string; status?: number; name?: string }): SignInProblem {
  const code = error.code ?? "";
  if (code === "email_not_confirmed") return "unconfirmed";
  if (code.startsWith("over_") || code === "too_many_requests" || error.status === 429) return "tooMany";
  if (code === "user_banned") return "inactive";
  if (error.name === "AuthRetryableFetchError" || (error.status ?? 0) >= 500 || error.status === 0) return "service";
  return "invalid";
}

export const isSignInProblem = (v: string | undefined): v is SignInProblem => !!v && Object.hasOwn(SIGN_IN_MESSAGES, v);
