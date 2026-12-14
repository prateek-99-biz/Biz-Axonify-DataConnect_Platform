import "server-only";
import { cookies } from "next/headers";
import { getAdapters } from "@/server/data";
import type { ClientPeriodRow, ClientSummary, Result, SourceKind } from "@/server/data/ports";
import { MIN_TREND_PROGRESS, parsePeriodKey, periodProgress, type Period, type PeriodProgress } from "@/server/metrics/period";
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
   * Only with `live`: one row per client per month (period "2026-12"), for Client 360's month view, the months they
   * cover, and the latest of them (the last 30 days). Empty when the monthly rows are not available.
   */
  monthRows: ClientPeriodRow[];
  availableMonths: string[];
  liveMonth: string | null;
}

export type ContextResult =
  | { ok: true; ctx: LoadedContext }
  | { ok: false; reason: string; source: SourceKind };

/**
 * URL params win, then the persisted cookie, then the latest period that has data.
 *
 * `live` (Client 360): the period comes from the URL only, may be a month, and defaults to the latest month, Axonify's
 * last 30 days, so a CSM opening a client sees how it stands now. A quarter or a year is chosen explicitly on the page.
 */
export async function loadContext(sp: SearchParams, opts: { live?: boolean } = {}): Promise<ContextResult> {
  const { analytics } = getAdapters();
  const [c, r, mo] = await Promise.all([
    analytics.listClients(),
    analytics.getClientPeriodRows(),
    opts.live ? analytics.getClientMonthRows().catch(() => null) : Promise.resolve(null),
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
    },
  };
}
