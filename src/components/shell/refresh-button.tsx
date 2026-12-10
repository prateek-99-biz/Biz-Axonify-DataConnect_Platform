"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { isRefreshResult, REFRESH_RESULTS } from "@/lib/refresh-results";

/**
 * Admin-only. Triggers the same sync as the daily job; the server enforces permission and a 60s cooldown.
 * With `signIn` (the hosted site without a service identity) it goes to Google's sign-in page first and the refresh
 * runs as that Google account; the result comes back in the address bar as a short code, shown here and then removed.
 */
export function RefreshButton({ asOf, signIn = false }: { asOf: string | null; signIn?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("refresh");
    if (!isRefreshResult(code)) return;
    const clients = Number(params.get("clients"));
    setMsg({ ok: code === "ok", text: code === "ok" && clients > 0 ? `Updated ${clients} clients` : REFRESH_RESULTS[code] });
    params.delete("refresh");
    params.delete("clients");
    const rest = params.toString();
    router.replace(`${pathname}${rest ? `?${rest}` : ""}`, { scroll: false });
  }, [pathname, router]);

  async function run() {
    setBusy(true);
    setMsg(null);
    if (signIn) {
      window.location.assign(`/api/sync/google?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return; // The page leaves for Google; the button stays busy until it does.
    }
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.ok) {
        setMsg({ ok: true, text: `Updated ${j.clients} clients` });
        router.refresh();
      } else {
        setMsg({ ok: false, text: j.reason ?? j.error ?? "Refresh failed" });
      }
    } catch {
      setMsg({ ok: false, text: "Network error" });
    } finally {
      setBusy(false);
    }
  }

  const title = `${asOf ? `Last synced ${asOf.slice(0, 16).replace("T", " ")} UTC` : "Not synced yet"}${signIn ? ". Opens Google sign-in; the refresh runs as the account you choose" : ""}`;
  return (
    <div className="flex shrink-0 items-center gap-2">
      {msg && <span role="status" className={`hidden max-w-[16rem] truncate text-xs lg:inline ${msg.ok ? "text-brand-ink" : "text-critical"}`} title={msg.text}>{msg.text}</span>}
      <Button size="sm" onClick={run} disabled={busy} title={title}>
        {/* Just the icon where the header is tight: on a phone, and on a tablet where the side menu takes 16rem. */}
        <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden /><span className="sr-only sm:not-sr-only md:sr-only lg:not-sr-only">{busy ? (signIn ? "Opening Google…" : "Refreshing…") : "Refresh Data"}</span>
      </Button>
    </div>
  );
}
