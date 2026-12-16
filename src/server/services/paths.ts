import type { ClientMilestoneRow, ClientPathRow } from "@/server/data/ports";
import { ratio } from "@/server/metrics/calculations";

/** Assigned paths added up: people-path pairs, so a person on two paths counts twice (as AdminZone's rows do). */
export interface PathTotals {
  paths: number;
  assigned: number;
  notStarted: number;
  inProgress: number;
  completed: number;
  /** Completed ÷ assigned. */
  completionRate: number | null;
  /** Average progress weighted by people assigned. */
  avgProgress: number | null;
}

export function pathTotals(rows: ClientPathRow[]): PathTotals {
  const t = rows.reduce(
    (a, r) => ({
      assigned: a.assigned + r.assignedUsers, notStarted: a.notStarted + r.notStarted, inProgress: a.inProgress + r.inProgress, completed: a.completed + r.completed,
      progressWeighted: a.progressWeighted + (r.avgProgress ?? 0) * r.assignedUsers, progressBase: a.progressBase + (r.avgProgress == null ? 0 : r.assignedUsers),
    }),
    { assigned: 0, notStarted: 0, inProgress: 0, completed: 0, progressWeighted: 0, progressBase: 0 },
  );
  return {
    paths: rows.length, assigned: t.assigned, notStarted: t.notStarted, inProgress: t.inProgress, completed: t.completed,
    completionRate: ratio(t.completed, t.assigned), avgProgress: ratio(t.progressWeighted, t.progressBase),
  };
}

/** Milestones due in a set of months, added up. */
export interface MilestoneTotals {
  onTime: number;
  late: number;
  notCompleted: number;
  /** Completions recorded before the milestone was set up (Axonify "Legacy Completed"): shown, but not counted as due. */
  legacy: number;
  /** Milestones due: on time + late + not completed. */
  due: number;
  /** On time ÷ due, AdminZone's "% Completed On Time". */
  onTimeRate: number | null;
  avgDaysOnTime: number | null;
  avgDaysLate: number | null;
}

export function milestoneTotals(rows: ClientMilestoneRow[], months?: Iterable<string>): MilestoneTotals {
  const set = months ? new Set(months) : null;
  const t = rows.filter((r) => !set || set.has(r.month)).reduce(
    (a, r) => ({ onTime: a.onTime + r.onTime, late: a.late + r.late, notCompleted: a.notCompleted + r.notCompleted, legacy: a.legacy + r.legacy, onTimeDays: a.onTimeDays + r.onTimeDays, lateDays: a.lateDays + r.lateDays }),
    { onTime: 0, late: 0, notCompleted: 0, legacy: 0, onTimeDays: 0, lateDays: 0 },
  );
  const due = t.onTime + t.late + t.notCompleted;
  return {
    onTime: t.onTime, late: t.late, notCompleted: t.notCompleted, legacy: t.legacy, due,
    onTimeRate: ratio(t.onTime, due), avgDaysOnTime: ratio(t.onTimeDays, t.onTime), avgDaysLate: ratio(t.lateDays, t.late),
  };
}

/** One line per milestone over the chosen months, most due first. */
export function milestonesByName(rows: ClientMilestoneRow[], months: Iterable<string>) {
  const set = new Set(months);
  const groups = new Map<string, ClientMilestoneRow[]>();
  for (const r of rows) if (set.has(r.month)) groups.set(r.milestoneId, [...(groups.get(r.milestoneId) ?? []), r]);
  return [...groups.values()]
    .map((rs) => ({ milestoneId: rs[0].milestoneId, milestone: rs[0].milestone, program: rs[0].program, daysAllowed: rs[0].daysAllowed, ...milestoneTotals(rs) }))
    .sort((a, b) => b.due - a.due || a.milestone.localeCompare(b.milestone));
}

/** Month by month, for the months given (in order), with nothing due shown as zeros. */
export function milestonesByMonth(rows: ClientMilestoneRow[], months: string[]) {
  return months.map((month) => ({ month, ...milestoneTotals(rows.filter((r) => r.month === month)) }));
}

/** Paths and milestones per client, for the list pages. */
export function byClient<T extends { clientId: string }>(rows: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.clientId, [...(m.get(r.clientId) ?? []), r]);
  return m;
}
