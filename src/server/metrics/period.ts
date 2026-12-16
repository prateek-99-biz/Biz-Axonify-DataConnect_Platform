/** Calendar quarters (fiscal calendar is an open assumption — see docs/ASSUMPTIONS.md). */
export type Quarter = 1 | 2 | 3 | 4;

export interface Period {
  year: number;
  /** null = full calendar year (or a month, when `month` is set) */
  quarter: Quarter | null;
  /**
   * 1-12: one calendar month, used only by Client 360. Axonify's row for a month is its 30-day snapshot at the month's
   * end, and the current month's is refreshed daily, so the latest month is "the last 30 days".
   */
  month?: number | null;
}

export const isMonth = (p: Period): p is Period & { month: number } => p.month != null;

const pad2 = (n: number) => String(n).padStart(2, "0");

export function quarterOf(date: Date): Period {
  return { year: date.getUTCFullYear(), quarter: (Math.floor(date.getUTCMonth() / 3) + 1) as Quarter };
}

export function periodKey(p: Period): string {
  if (isMonth(p)) return `${p.year}-${pad2(p.month)}`;
  return p.quarter ? `${p.year}-Q${p.quarter}` : `${p.year}`;
}

/** Reads 2026, 2026-Q4 and, only when `months` is set, 2026-12. */
export function parsePeriodKey(key: string, opts: { months?: boolean } = {}): Period | null {
  const mo = opts.months ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key) : null;
  if (mo) return { year: Number(mo[1]), quarter: null, month: Number(mo[2]) };
  const m = /^(\d{4})(?:-Q([1-4]))?$/.exec(key);
  if (!m) return null;
  return { year: Number(m[1]), quarter: m[2] ? (Number(m[2]) as Quarter) : null };
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function periodLabel(p: Period): string {
  if (isMonth(p)) return `${MONTH_NAMES[p.month - 1]} ${p.year}`;
  return p.quarter ? `Q${p.quarter} ${p.year}` : `FY ${p.year}`;
}

/** Previous period of the same granularity (MoM for months, QoQ for quarters, YoY for years). */
export function previousPeriod(p: Period): Period {
  if (isMonth(p)) return p.month === 1 ? { year: p.year - 1, quarter: null, month: 12 } : { year: p.year, quarter: null, month: p.month - 1 };
  if (!p.quarter) return { year: p.year - 1, quarter: null };
  return p.quarter === 1 ? { year: p.year - 1, quarter: 4 } : { year: p.year, quarter: (p.quarter - 1) as Quarter };
}

/** Same period one year earlier (YoY comparator). */
export function yearAgo(p: Period): Period {
  return { year: p.year - 1, quarter: p.quarter, month: p.month };
}

/** Row keys covered by a period, in order: its quarters, or the month itself (month rows are keyed 2026-12). */
export function quartersIn(p: Period): string[] {
  if (isMonth(p)) return [periodKey(p)];
  return p.quarter ? [periodKey(p)] : [1, 2, 3, 4].map((q) => `${p.year}-Q${q}`);
}

export function compareQuarterKeys(a: string, b: string): number {
  return a.localeCompare(b);
}

/** Inclusive range of quarter keys between two quarter periods. */
export function quarterRange(from: Period, to: Period): string[] {
  const out: string[] = [];
  let y = from.year;
  let q = from.quarter ?? 1;
  const endY = to.year;
  const endQ = to.quarter ?? 4;
  while (y < endY || (y === endY && q <= endQ)) {
    out.push(`${y}-Q${q}`);
    q++;
    if (q > 4) {
      q = 1;
      y++;
    }
  }
  return out;
}

export interface PeriodProgress { fraction: number; covered: number; total: number }

/**
 * How many of a period's days the data covers, given when it was last refreshed. Only whole days count: a refresh at
 * 05:15 on 19 November covers 1 October to 18 November. A finished period is 1.
 */
export function periodProgress(p: Period, asOfIso: string): PeriodProgress {
  // A month's figures are a whole 30-day window (the current month's ends on the refresh day), never part of one.
  if (isMonth(p)) return { fraction: 1, covered: 30, total: 30 };
  const start = Date.UTC(p.year, p.quarter ? (p.quarter - 1) * 3 : 0, 1);
  const end = p.quarter ? Date.UTC(p.year, p.quarter * 3, 1) : Date.UTC(p.year + 1, 0, 1);
  const total = Math.round((end - start) / 86_400_000);
  const covered = Math.min(total, Math.max(0, Math.floor((Date.parse(asOfIso) - start) / 86_400_000)));
  return { fraction: total === 0 ? 1 : covered / total, covered, total };
}

/**
 * Days of data behind a list of months ("2026-10"): whole months before the refresh, and the elapsed part of the month
 * it happened in. Months after the refresh count nothing. Used to compare totals at the same pace when a period is
 * still in progress (49 days of Q4 against 92 of Q3).
 */
export function daysCovered(months: Iterable<string>, asOfIso?: string): number {
  const asOf = asOfIso ? Date.parse(asOfIso) : Number.POSITIVE_INFINITY;
  let days = 0;
  for (const m of months) {
    const [y, mo] = m.split("-").map(Number);
    const start = Date.UTC(y, mo - 1, 1), end = Date.UTC(y, mo, 1);
    days += (Math.min(end, Math.max(start, asOf)) - start) / 86_400_000;
  }
  return days;
}

/** Below this share of the period, a change against the previous period compares a few weeks with a whole one, so it is not flagged. */
export const MIN_TREND_PROGRESS = 0.5;

/** "14 Dec": the day of a refresh. */
export function asOfDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export interface PeriodOption { value: string; label: string }

export interface PeriodChoices {
  /** The last 30 days (no `period` in the URL), when there are monthly rows. */
  live: PeriodOption | null;
  months: PeriodOption[];
  quarters: PeriodOption[];
  years: PeriodOption[];
}

/**
 * What the pages that open on the last 30 days (Client 360, the client list, Portfolio, Alerts) offer under Period:
 * the last 30 days, the 12 months before it, the last 8 quarters and the last 4 years.
 */
export function periodChoices(o: { asOf: string; liveMonth: string | null; availableMonths: string[]; availablePeriods: string[] }): PeriodChoices {
  return {
    live: o.liveMonth ? { value: "", label: `Last 30 days (to ${asOfDay(o.asOf)})` } : null,
    months: o.availableMonths.filter((x) => x !== o.liveMonth).reverse().slice(0, 12).map((x) => ({ value: x, label: periodLabel(parsePeriodKey(x, { months: true })!) })),
    quarters: [...o.availablePeriods].reverse().slice(0, 8).map((x) => ({ value: x, label: periodLabel(parsePeriodKey(x)!) })),
    years: [...new Set(o.availablePeriods.map((x) => x.slice(0, 4)))].reverse().slice(0, 4).map((y) => ({ value: y, label: `FY ${y}` })),
  };
}


/**
 * The month of a refresh while it is still running ("2026-12" on 15 December), or null on its last day, when the month's
 * counts are complete. Feature and Max counts are by calendar month, so this month's are only month to date.
 */
export function openMonthAt(iso: string): string | null {
  const d = new Date(iso);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return d.getUTCDate() < lastDay ? iso.slice(0, 7) : null;
}
