import "server-only";
import { cookies } from "next/headers";
import { getAdapters } from "@/server/data";
import type { ClientPeriodRow, ClientSummary, Result, SourceKind } from "@/server/data/ports";
import { isMonth, MIN_TREND_PROGRESS, parsePeriodKey, periodKey, periodProgress, type Period, type PeriodProgress } from "@/server/metrics/period";
import { monthPeriodRows } from "@/server/metrics/features";
import type { Filters } from "./portfolio";

export const FILTER_COOKIE = "ci_filters";

export type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export interface LoadedContext {
  filters: Filters;
  clients: ClientSummary[];
  rows: ClientPeriodRow[];
  source: SourceKind;
  asOf: string;
  /** How much of the chosen period the data covers. */
  progress: PeriodProgress;
  availablePeriods: string[];
  /**
   * Only with `live` or `months`: one row per client per month (period "2026-12"), for the month views, the months they
   * cover, and the latest of them (the last 30 days). Empty when the monthly rows are not available.
   */
  monthRows: ClientPeriodRow[];
  availableMonths: string[];
  liveMonth: string | null;
  /** The rows the chosen period is read from: the monthly ones for a month, the quarterly ones otherwise. */
  periodRows: ClientPeriodRow[];
  /** True when the chosen period is the latest month, Axonify's last 30 days. */
  isLive: boolean;
  /** The month of the refresh while it is not over ("2026-12"), whose feature and Max counts are month to date. */
  openMonth: string | null;
}

export type ContextResult =
  | { ok: true; ctx: LoadedContext }
  | { ok: false; reason: string; source: SourceKind };

/**
 * URL params win, then the persisted cookie, then the latest period that has data.
 *
 * `live` (Client 360, the client list, Portfolio, Alerts): the period comes from the URL only, may be a month, and
 * defaults to the latest month, Axonify's last 30 days, so a CSM sees how clients stand now. A quarter or a year is
 * chosen explicitly. The saved period (the cookie) is left for the pages that review a whole quarter.
 * `months`: load the monthly rows without changing how the period is picked (the layout, for the filter bar and alerts).
 */
export async function loadContext(sp: SearchParams, opts: { live?: boolean; months?: boolean } = {}): Promise<ContextResult> {
  const { analytics } = getAdapters();
  const [c, r, mo] = await Promise.all([
    analytics.listClients(),
    analytics.getClientPeriodRows(),
    opts.live || opts.months ? analytics.getClientMonthRows().catch(() => null) : Promise.resolve(null),
  ]);
  const bad = [c, r].find((x): x is Extract<Result<unknown>, { status: "unavailable" }> => x.status === "unavailable");
  if (bad) return { ok: false, reason: bad.reason, source: bad.source };
  if (c.status !== "ok" || r.status !== "ok") return { ok: false, reason: "Unavailable", source: analytics.kind };

  let saved: { client?: string; industry?: string; period?: string } = {};
  try {
    saved = JSON.parse((await cookies()).get(FILTER_COOKIE)?.value ?? "{}");
  } catch {
    /* ignore corrupt cookie */
  }
  const availablePeriods = [...new Set(r.data.map((x) => x.period))].sort();
  const latest = availablePeriods.at(-1);
  const pick = (k: "client" | "industry" | "period") => one(sp[k]) ?? saved[k];

  // The month of the refresh is not over unless the refresh ran on its last day.
  const asOfDate = new Date(r.asOf);
  const lastDay = new Date(Date.UTC(asOfDate.getUTCFullYear(), asOfDate.getUTCMonth() + 1, 0)).getUTCDate();
  const openMonth = asOfDate.getUTCDate() < lastDay ? r.asOf.slice(0, 7) : null;
  const monthRows = mo?.status === "ok" ? monthPeriodRows(mo.data, openMonth) : [];
  const availableMonths = [...new Set(monthRows.map((x) => x.period))].sort();
  const liveMonth = availableMonths.at(-1) ?? null;

  const clientId = pick("client");
  const industry = pick("industry");
  const fallback = parsePeriodKey(latest ?? "") ?? { year: new Date().getUTCFullYear(), quarter: 1 };
  const period: Period = opts.live
    ? parsePeriodKey(one(sp.period) ?? "", { months: availableMonths.length > 0 }) ?? parsePeriodKey(liveMonth ?? "", { months: true }) ?? fallback
    : parsePeriodKey(pick("period") ?? "") ?? fallback;

  const progress = periodProgress(period, r.asOf);

  return {
    ok: true,
    ctx: {
      filters: {
        client: clientId && clientId !== "all" && c.data.some((x) => x.id === clientId) ? clientId : null,
        industry: industry && industry !== "all" && c.data.some((x) => x.industry === industry) ? industry : null,
        period,
        inProgress: progress.fraction < MIN_TREND_PROGRESS,
      },
      clients: c.data,
      rows: r.data,
      source: c.source,
      asOf: r.asOf,
      progress,
      availablePeriods,
      monthRows,
      availableMonths,
      liveMonth,
      periodRows: isMonth(period) ? monthRows : r.data,
      isLive: isMonth(period) && periodKey(period) === liveMonth,
      openMonth,
    },
  };
}
