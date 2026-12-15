import "server-only";
import { getAdapters } from "@/server/data";
import { monthsIn } from "@/server/metrics/features";
import type { Period } from "@/server/metrics/period";
import { byClient, milestoneTotals, pathTotals } from "./paths";

export interface ClientProgramSummary {
  /** Completed ÷ assigned over the client's assigned paths (latest refresh). */
  pathCompletion: number | null;
  /** On time ÷ due over milestones due in the period, up to the refresh. */
  milestonesOnTime: number | null;
}

/**
 * Path completion and milestones on time per client, for the list pages. Empty when paths and milestones have not been
 * refreshed yet, so those pages simply leave the columns out.
 */
export async function programSummaries(period: Period, asOf: string): Promise<Map<string, ClientProgramSummary>> {
  const { analytics } = getAdapters();
  const [paths, milestones] = await Promise.all([
    analytics.getClientPathRows().catch(() => null),
    analytics.getClientMilestoneRows().catch(() => null),
  ]);
  const months = monthsIn(period).filter((m) => m <= asOf.slice(0, 7));
  const p = paths?.status === "ok" ? byClient(paths.data) : new Map();
  const m = milestones?.status === "ok" ? byClient(milestones.data) : new Map();
  const out = new Map<string, ClientProgramSummary>();
  for (const id of new Set([...p.keys(), ...m.keys()])) {
    out.set(id, { pathCompletion: pathTotals(p.get(id) ?? []).completionRate, milestonesOnTime: milestoneTotals(m.get(id) ?? [], months).onTimeRate });
  }
  return out;
}
