/** Refresh results that come back in the address bar after Google sign-in. Only these codes are shown; anything else is ignored. */
export const REFRESH_RESULTS = {
  ok: "Data refreshed",
  busy: "A refresh is already running",
  cooldown: "Data was refreshed less than a minute ago. Try again shortly",
  unavailable: "Refresh failed. Data Reliability shows why",
  error: "Refresh failed. Data Reliability shows why",
  cancelled: "Google sign-in was cancelled. Nothing was refreshed",
  expired: "The sign-in took too long or started in another tab. Press Refresh Data again",
  google: "Google did not accept the sign-in. Press Refresh Data again",
  scope: "BigQuery access was not granted on Google's page. Press Refresh Data again and allow it",
  unconfigured: "Google sign-in for refresh is not set up on this site",
} as const;
export type RefreshResult = keyof typeof REFRESH_RESULTS;
export const isRefreshResult = (v: string | null): v is RefreshResult => !!v && Object.hasOwn(REFRESH_RESULTS, v);
