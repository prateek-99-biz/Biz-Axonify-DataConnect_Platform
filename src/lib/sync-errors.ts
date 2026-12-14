export interface SyncFailureHelp { summary: string; fix: string }

/**
 * Where a refresh ran, read from what the run recorded as `triggeredBy`: the website's Refresh Data with Google sign-in,
 * the laptop's scheduled or `sync:now` run, Vercel's own daily job, or (older runs, which only recorded an email) unknown.
 */
export type RefreshSource = "website" | "laptop" | "vercel" | "unknown";
export function refreshSource(triggeredBy: string | null | undefined): RefreshSource {
  if (!triggeredBy) return "unknown";
  if (triggeredBy.includes("(Google sign-in)")) return "website";
  if (triggeredBy === "scheduler") return "laptop";
  if (triggeredBy === "vercel-cron") return "vercel";
  return "unknown";
}

const SIGN_IN_FIX: Record<RefreshSource, string> = {
  website: "Press Refresh Data again and sign in with Google.",
  laptop: "On the refresh computer, run npm run sync:now: it opens the Google sign-in, then refreshes.",
  vercel: "The site's own Google identity was refused: check the Google setup in docs/DATA_REFRESH.md (Option B).",
  unknown: "On the website, press Refresh Data again and sign in with Google. On the refresh computer, run npm run sync:now.",
};

const ACCESS_FIX: Record<RefreshSource, string> = {
  website: "The Google account chosen at sign-in cannot read the Axonify data. Sign in with an account that has BigQuery Data Viewer and BigQuery Job User on the data's project, or ask that project's admin to grant them.",
  laptop: "The Google account signed in on the refresh computer needs BigQuery Data Viewer and BigQuery Job User on the data's project.",
  vercel: "The site's service account needs BigQuery Data Viewer and BigQuery Job User on the data's project.",
  unknown: "The Google account used needs BigQuery Data Viewer and BigQuery Job User on the data's project.",
};

/**
 * Turns the raw text of a failed refresh into a plain sentence and what to do about it, worded for where the refresh ran.
 * Returns null for anything not recognised, so an unknown error is still shown exactly as it came.
 */
export function explainSyncFailure(message: string, source: RefreshSource = "unknown"): SyncFailureHelp | null {
  if (/default credentials|invalid_rapt|invalid_grant|reauth|application-default/i.test(message)) {
    return { summary: "Google sign-in has expired.", fix: SIGN_IN_FIX[source] };
  }
  if (/\b403\b|permission|access ?denied|not authorized/i.test(message)) {
    return { summary: "Google denied access to the data.", fix: ACCESS_FIX[source] };
  }
  if (/ETIMEDOUT|ECONNRESET|ENOTFOUND|timed out|timeout|fetch failed/i.test(message)) {
    return { summary: "The connection timed out.", fix: "Try the refresh again in a few minutes." };
  }
  return null;
}
