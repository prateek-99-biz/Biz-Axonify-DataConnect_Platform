"use client";

import { ErrorPanel } from "@/components/ui/error-panel";

/**
 * Catches what the section error pages cannot: a failure in a section's own layout, such as the sign-in check when the
 * database is out of reach, and errors on the sign-in pages.
 */
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="flex min-h-screen items-start justify-center p-4"><ErrorPanel error={error} reset={reset} /></main>;
}
