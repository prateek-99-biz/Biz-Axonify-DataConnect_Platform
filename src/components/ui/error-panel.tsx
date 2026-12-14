"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, CALLOUT_CRITICAL } from "@/components/ui/primitives";
import { isStaleVersionError, reloadForNewVersion } from "@/lib/stale-version";
import { isDataServiceDown } from "@/lib/service-errors";
import { cn } from "@/lib/utils";

/**
 * What every error page shows. A page left open across a deploy is reloaded onto the new version; a database outage is
 * said in plain words; anything else gets a reference to pass on. `hardReload` is for the top-level error page, which
 * replaces the whole page and so retries by reloading it.
 */
export function ErrorPanel({ error, reset, hardReload = false }: { error: Error & { digest?: string }; reset: () => void; hardReload?: boolean }) {
  const router = useRouter();
  const stale = isStaleVersionError(error);
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => { if (stale && !reloadForNewVersion()) setGaveUp(true); }, [stale]);

  if (stale && !gaveUp) return <p role="status" className="mx-auto mt-10 max-w-lg p-8 text-center text-sm text-slate-500">Updating to the latest version…</p>;

  const down = isDataServiceDown(error);
  const retry = () => {
    if (hardReload) return window.location.reload();
    reset();
    router.refresh();
  };
  return (
    <div role="alert" className={cn("glass mx-auto mt-10 max-w-lg p-8 text-center", CALLOUT_CRITICAL)}>
      <p className="font-semibold">{down ? "The data service can't be reached right now" : "Something went wrong loading this page"}</p>
      <p className="mt-2 text-xs">
        {down
          ? "This is usually brief, so try again in a moment. If it keeps happening, the network you are on may be blocking the database: try another network, or ask IT."
          : "Try again. If it keeps happening, send the reference below to whoever looks after the platform."}
      </p>
      {!down && error.digest && <p className="mt-2 text-[11px] opacity-80">Reference: {error.digest}</p>}
      <Button className="mt-4" onClick={retry}>Try again</Button>
    </div>
  );
}
