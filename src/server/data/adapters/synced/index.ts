/**
 * Reads the daily-synced reporting summaries from Postgres (filled by src/server/sync). Fast and free:
 * pages never hit BigQuery. Capabilities not covered by the summaries return `unavailable` honestly.
 */
import { db } from "@/server/db";
import { cached, SNAPSHOT_STALE_MS, SNAPSHOT_TTL_MS } from "@/server/cache";
import type { AnalyticsPort, ClientMilestoneRow, ClientMonthRow, ClientPathRow, ClientPeriodRow, ClientSummary, Result } from "../../ports";
import { applySalesforce, fromDb } from "../../salesforce-overlay";
import { withMonthlyParticipation } from "@/server/metrics/features";

const unavailable = (reason: string): Result<never> => ({ status: "unavailable", reason, source: "synced" });

function lastSync(): Promise<Date | null> {
  return cached("snap:lastSync", SNAPSHOT_TTL_MS, async () => {
    const run = await db.syncRun.findFirst({ where: { status: "ok" }, orderBy: { finishedAt: "desc" } });
    return run?.finishedAt ?? null;
  }, SNAPSHOT_STALE_MS);
}

const NO_SYNC = "No data has been synced yet. An admin can press “Refresh data” once the BigQuery mapping is configured.";
const NO_PATHS = "Assigned paths and milestones have not been synced yet. Apply the latest database migration (npm run db:deploy), then refresh the data.";
const NO_MONTHS = "Monthly feature and Max usage has not been synced yet. Apply the latest database migration (npm run db:deploy), then refresh the data.";

export const syncedAnalytics: AnalyticsPort = {
  kind: "synced",

  async listClients() {
    // Independent queries: start both, so this costs one round trip instead of two.
    const [at, rows, accounts] = await Promise.all([
      lastSync(),
      cached("snap:clients", SNAPSHOT_TTL_MS, () => db.syncClient.findMany({ orderBy: { name: "asc" } }), SNAPSHOT_STALE_MS),
      cached("snap:salesforce", SNAPSHOT_TTL_MS, async () => (await db.salesforceAccount.findMany()).map(fromDb), SNAPSHOT_STALE_MS),
    ]);
    if (!at) return unavailable(NO_SYNC);
    const data: ClientSummary[] = applySalesforce(rows.map((r) => ({ ...r })), accounts);
    return { status: "ok", data, source: "synced", asOf: at.toISOString() };
  },

  async getClientPeriodRows(clientIds) {
    const key = clientIds ? [...clientIds].sort().join(",") : "*";
    const [at, rows] = await Promise.all([
      lastSync(),
      // Participation is the monthly share (Axonify's Participation report), so each quarter carries its months' totals.
      // Without the monthly table the rows still load and participation falls back to the quarterly count.
      cached(`snap:periods:${key}`, SNAPSHOT_TTL_MS, async () => {
        const where = clientIds ? { clientId: { in: clientIds } } : undefined;
        const [periods, months] = await Promise.all([
          db.syncClientPeriod.findMany({ where }),
          db.syncClientMonth.findMany({ where, select: { clientId: true, month: true, activeUsers: true, trainingUsers: true, loggedInUsers: true } }).catch(() => []),
        ]);
        return withMonthlyParticipation(periods as ClientPeriodRow[], months as ClientMonthRow[]);
      }, SNAPSHOT_STALE_MS),
    ]);
    if (!at) return unavailable(NO_SYNC);
    return { status: "ok", data: rows, source: "synced", asOf: at.toISOString() };
  },

  async getClientMonthRows(clientIds) {
    const at = await lastSync();
    if (!at) return unavailable(NO_SYNC);
    try {
      const rows = await cached(`snap:months:${clientIds ? [...clientIds].sort().join(",") : "*"}`, SNAPSHOT_TTL_MS,
        () => db.syncClientMonth.findMany({ where: clientIds ? { clientId: { in: clientIds } } : undefined }), SNAPSHOT_STALE_MS);
      if (rows.length === 0) return unavailable(NO_MONTHS);
      return { status: "ok", data: rows as ClientMonthRow[], source: "synced", asOf: at.toISOString() };
    } catch {
      // The table arrives with migration 0007; until it is applied the feature pages explain instead of failing.
      return unavailable(NO_MONTHS);
    }
  },

  async getClientPathRows(clientIds) {
    const at = await lastSync();
    if (!at) return unavailable(NO_SYNC);
    try {
      const rows = await cached(`snap:paths:${clientIds ? [...clientIds].sort().join(",") : "*"}`, SNAPSHOT_TTL_MS,
        () => db.syncClientPath.findMany({ where: clientIds ? { clientId: { in: clientIds } } : undefined }), SNAPSHOT_STALE_MS);
      return { status: "ok", data: rows as ClientPathRow[], source: "synced", asOf: at.toISOString() };
    } catch {
      // The table arrives with migration 0011.
      return unavailable(NO_PATHS);
    }
  },

  async getClientMilestoneRows(clientIds) {
    const at = await lastSync();
    if (!at) return unavailable(NO_SYNC);
    try {
      const rows = await cached(`snap:milestones:${clientIds ? [...clientIds].sort().join(",") : "*"}`, SNAPSHOT_TTL_MS,
        () => db.syncClientMilestone.findMany({ where: clientIds ? { clientId: { in: clientIds } } : undefined }), SNAPSHOT_STALE_MS);
      return { status: "ok", data: rows as ClientMilestoneRow[], source: "synced", asOf: at.toISOString() };
    } catch {
      return unavailable(NO_PATHS);
    }
  },

  async getTeamTree() {
    return unavailable("Team hierarchy is not part of the synced summaries yet.");
  },
  async getUsers() {
    return unavailable("User-level data is not part of the synced summaries yet.");
  },
  async getSourceCoverage() {
    return unavailable("Source coverage is not part of the synced summaries yet. Sync history is shown on the Data reliability page.");
  },
};
