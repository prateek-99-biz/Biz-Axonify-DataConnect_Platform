/**
 * Which of the global filters a page actually reads. Showing the rest would only be controls that do nothing there.
 * `live`: the page opens on the last 30 days and picks its period from one Period list (last 30 days, months, quarters,
 * years) that lives in the URL only, so the quarter saved for the review pages is left alone.
 */
export interface FilterScope { client: boolean; industry: boolean; period: boolean; live: boolean }

const ALL: FilterScope = { client: true, industry: true, period: true, live: false };
const LIVE_ALL: FilterScope = { ...ALL, live: true };
const PERIOD_ONLY: FilterScope = { client: false, industry: false, period: true, live: false };
const LIVE_PERIOD_ONLY: FilterScope = { ...PERIOD_ONLY, live: true };
const NONE: FilterScope = { client: false, industry: false, period: false, live: false };

// Pages that ignore the filters entirely.
const UNFILTERED = ["/settings", "/data-reliability", "/how-it-works", "/metrics", "/renewals"];

// The internal and Insights pages pick their own clients (a CSM's book, a client to focus on, or everyone), so only the period applies.
const PERIOD_PAGES = ["/csm", "/alerts", "/internal", "/insights"];

// Pages about how clients stand now, which open on the last 30 days. The Insights pages, Compare and the client
// dashboards review whole quarters and keep the saved quarter.
const LIVE_PAGES = ["/portfolio", "/clients", "/alerts"];

/**
 * Compare picks its own clients with tick boxes, so it uses only the period. A client's profile (Client 360) is one client
 * and has its own period picker, which opens on the last 30 days, so it takes none of the global filters.
 * A page that is not listed gets every filter, so a new page is never left without them by accident.
 */
export function filterScope(path: string): FilterScope {
  if (UNFILTERED.some((p) => path === p || path.startsWith(p + "/"))) return NONE;
  if (path === "/clients/compare") return PERIOD_ONLY;
  if (path.startsWith("/clients/")) return NONE;
  const live = LIVE_PAGES.includes(path);
  if (PERIOD_PAGES.some((p) => path === p || path.startsWith(p + "/"))) return live ? LIVE_PERIOD_ONLY : PERIOD_ONLY;
  return live ? LIVE_ALL : ALL;
}

/**
 * The filters a menu link carries from the page at `from` to `to`, as a query string. Client and industry always travel.
 * The period travels only between pages that keep the saved period: a page that opens on the last 30 days starts there
 * however it is reached, and the period picked on one stays on that page.
 */
export function carriedFilters(sp: { get(key: string): string | null }, from: string, to: string): string {
  // A client profile's period is its own too (it opens on the last 30 days).
  const profile = from.startsWith("/clients/") && from !== "/clients/compare";
  const withPeriod = !profile && !filterScope(from).live && !filterScope(to).live;
  return ["client", "industry", ...(withPeriod ? ["period"] : [])]
    .filter((k) => sp.get(k))
    .map((k) => `${k}=${encodeURIComponent(sp.get(k)!)}`)
    .join("&");
}
