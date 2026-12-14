"use client";

import "./globals.css";
import { ErrorPanel } from "@/components/ui/error-panel";

/** The last resort, when even the root layout fails. It replaces the whole page, so it brings its own html and body. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <main className="flex min-h-screen items-start justify-center p-4"><ErrorPanel error={error} reset={reset} hardReload /></main>
      </body>
    </html>
  );
}
