import { unstable_isUnrecognizedActionError } from "next/navigation";

/**
 * A page that was open before a deploy still holds the old version's form IDs and script files. Pressing a button on it
 * (Sign in, Sign out, Save) or opening a page that needs an old script then fails. Reloading picks up the new version,
 * so these errors are answered with one reload instead of an error screen.
 */
export function isStaleVersionError(error: unknown): boolean {
  if (unstable_isUnrecognizedActionError(error)) return true;
  const e = error as { name?: string; message?: string } | null | undefined;
  if (!e) return false;
  if (e.name === "ChunkLoadError") return true;
  return /Server Action .* was not found on the server|Failed to find Server Action|Loading (CSS )?chunk [\w-]+ failed/i.test(e.message ?? "");
}

const RELOADED_AT = "stale-version-reloaded-at";
export const UPDATE_NOTICE = "stale-version-notice";
/** A second stale error this soon after a reload means reloading does not help, so the error is shown instead. */
const LOOP_GUARD_MS = 30_000;

/** Reloads once to pick up the new version, and leaves a note so the reloaded page can say why. False if it just did. */
export function reloadForNewVersion(now = Date.now()): boolean {
  try {
    if (now - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < LOOP_GUARD_MS) return false;
    sessionStorage.setItem(RELOADED_AT, String(now));
    sessionStorage.setItem(UPDATE_NOTICE, "1");
  } catch {
    // Storage blocked: reload anyway; without the guard a loop is still impossible, as a fresh page has no stale IDs.
  }
  window.location.reload();
  return true;
}
