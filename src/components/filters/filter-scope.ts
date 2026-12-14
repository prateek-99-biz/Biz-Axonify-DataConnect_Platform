/** Which of the global filters a page actually reads. Showing the rest would only be controls that do nothing there. */
export interface FilterScope { client: boolean; industry: boolean; period: boolean }

const ALL: FilterScope = { client: true, industry: true, period: true };
const PERIOD_ONLY: FilterScope = { client: false, industry: false, period: true };
const NONE: FilterScope = { client: false, industry: false, period: false };

// Pages that ignore the filters entirely.
const UNFILTERED = ["/settings", "/data-reliability", "/how-it-works", "/metrics", "/renewals"];

// The internal and Insights pages pick their own clients (a CSM's book, a client to focus on, or everyone), so only the period applies.
const PERIOD_PAGES = ["/csm", "/alerts", "/internal", "/insights"];

/**
 * Compare picks its own clients with tick boxes, so it uses only the period. A client's profile (Client 360) is one client
 * and has its own period picker, which opens on the last 30 days, so it takes none of the global filters.
 * A page that is not listed gets every filter, so a new page is never left without them by accident.
 */
export function filterScope(path: string): FilterScope {
  if (UNFILTERED.some((p) => path === p || path.startsWith(p + "/"))) return NONE;
  if (path === "/clients/compare") return PERIOD_ONLY;
  if (path.startsWith("/clients/")) return NONE;
  if (PERIOD_PAGES.some((p) => path === p || path.startsWith(p + "/"))) return PERIOD_ONLY;
  return ALL;
}
