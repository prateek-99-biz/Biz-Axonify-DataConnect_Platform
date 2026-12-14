"use client";

import { useEffect, useState } from "react";
import { isStaleVersionError, reloadForNewVersion, UPDATE_NOTICE } from "@/lib/stale-version";

/**
 * On every page. Catches the errors a page left open across a deploy throws when used, reloads it onto the new
 * version, and afterwards says once why the page reloaded, so the person knows to press their button again.
 */
export function VersionGuard() {
  const [notice, setNotice] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(UPDATE_NOTICE)) {
        sessionStorage.removeItem(UPDATE_NOTICE);
        setNotice(true);
      }
    } catch {
      // Storage blocked: no notice, nothing else changes.
    }
    const onError = (e: ErrorEvent) => { if (isStaleVersionError(e.error ?? { message: e.message })) reloadForNewVersion(); };
    const onRejection = (e: PromiseRejectionEvent) => { if (isStaleVersionError(e.reason)) reloadForNewVersion(); };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(false), 10_000);
    return () => clearTimeout(t);
  }, [notice]);

  if (!notice) return null;
  return (
    <div role="status" className="glass fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 !rounded-xl px-4 py-2.5 text-xs shadow-lg">
      <span>The site was updated while this page was open, so it reloaded. Please try that again.</span>
      <button type="button" onClick={() => setNotice(false)} className="shrink-0 font-semibold underline">Dismiss</button>
    </div>
  );
}
