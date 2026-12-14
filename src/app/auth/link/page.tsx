import { AuthCard } from "@/components/auth/auth-card";
import { HashSession, LinkFailed } from "@/components/auth/hash-session";
import { safeCallbackUrl } from "@/lib/safe-redirect";

/**
 * Where email links land when the server cannot read them: Supabase's default invitation links carry the session after
 * the "#". The page says it is checking while the browser signs the person in from it, then sends them on.
 */
export default async function LinkPage({ searchParams }: { searchParams: Promise<{ next?: string; failed?: string }> }) {
  const sp = await searchParams;
  const next = safeCallbackUrl(sp.next, "/");
  return (
    <AuthCard title="Your Email Link">
      {sp.failed ? <LinkFailed /> : <HashSession forward={next} />}
    </AuthCard>
  );
}
