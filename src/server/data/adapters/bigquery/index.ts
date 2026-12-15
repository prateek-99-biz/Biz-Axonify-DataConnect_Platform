/**
 * Live BigQuery adapter. It reads ONLY the optimized reporting tables, never DataConnect views directly,
 * and every table/column name comes from the mapping file (config/bigquery-mapping.json). No table names
 * are assumed in code. Unmapped capabilities return `unavailable` with an explanation instead of mock data.
 */
import { bigQueryClient } from "@/server/google/bigquery-client";
import { readFileSync } from "node:fs";
import { z } from "zod";
import type { AnalyticsPort, ClientMilestoneRow, ClientMonthRow, ClientPathRow, ClientPeriodRow, ClientSummary, Result } from "../../ports";
import { bqConfig, runQuery } from "@/server/dashboard/bigquery/load";

const asNum = (v: unknown) => { const x = v && typeof v === "object" && "value" in v ? (v as { value: unknown }).value : v; const n = Number(x); return Number.isFinite(n) ? n : 0; };

const col = z.string().min(1);
const mappingSchema = z.object({
  clients: z
    .object({
      table: col,
      columns: z.object({
        id: col, name: col, industry: col, csmEmail: col, csmName: col, axonifyTenantId: col, salesforceAccountId: col,
      }),
    })
    .optional(),
  clientPeriod: z
    .object({
      table: col,
      columns: z.object({
        clientId: col, period: col, registeredUsers: col, activeUsers: col, trainingUsers: col,
        knowledgeLearners: col, avgKnowledge: col, retainedUsers: col,
        previousActiveUsers: col, sessions: col, featuresAvailable: col, featuresUsed: col,
      }),
    })
    .optional(),
});
type Mapping = z.infer<typeof mappingSchema>;

const unavailable = (reason: string): Result<never> => ({ status: "unavailable", reason, source: "bigquery" });

/** Maps one `clientMonthly` result row (snake_case, possibly BigQuery numeric wrappers) to the port's shape. */
export function toMonthRow(r: Record<string, unknown>): ClientMonthRow {
  return {
    clientId: String(asNum(r.tenant_id)), month: String(r.month),
    activeUsers: asNum(r.active_users), loggedInUsers: asNum(r.logged_in_users), trainingUsers: asNum(r.training_users),
    learningSeconds: asNum(r.learning_seconds),
    maxQueries: asNum(r.max_queries), maxUsers: asNum(r.max_users), maxGrounded: asNum(r.max_grounded), maxRated: asNum(r.max_rated), maxNegative: asNum(r.max_negative),
    gameUsers: asNum(r.game_users), gamesPlayed: asNum(r.games_played), rewardUsers: asNum(r.reward_users),
    recognitionsSent: asNum(r.recognitions_sent), recognitionUsers: asNum(r.recognition_users),
    broadcastsSent: asNum(r.broadcasts_sent), commsReachUsers: asNum(r.comms_reach_users), commsResponseUsers: asNum(r.comms_response_users),
    chatMessages: asNum(r.chat_messages), chatUsers: asNum(r.chat_users), communityUsers: asNum(r.community_users), discoverUsers: asNum(r.discover_users),
    tasksCompleted: asNum(r.tasks_completed), taskUsers: asNum(r.task_users), formsSubmitted: asNum(r.forms_submitted), formUsers: asNum(r.form_users),
    eventAttendees: asNum(r.event_attendees),
    registeredUsers: asNum(r.registered_users), retainedUsers: asNum(r.retained_users), sessions: asNum(r.sessions),
  };
}

const asText = (v: unknown): string | null => { const x = v && typeof v === "object" && "value" in v ? (v as { value: unknown }).value : v; return x == null || x === "" ? null : String(x); };
const asNumOrNull = (v: unknown): number | null => (asText(v) == null ? null : asNum(v));

/** Maps one `clientPaths` result row to the port's shape. */
export function toPathRow(r: Record<string, unknown>): ClientPathRow {
  return {
    clientId: String(asNum(r.tenant_id)), programId: String(asText(r.program_id)), programName: asText(r.program_name) ?? "Unnamed path",
    programStatus: asText(r.program_status), startDate: asText(r.start_date), endDate: asText(r.end_date),
    assignedUsers: asNum(r.assigned_users), notStarted: asNum(r.not_started), inProgress: asNum(r.in_progress), completed: asNum(r.completed),
    avgProgress: asNumOrNull(r.avg_progress), avgDaysToComplete: asNumOrNull(r.avg_days_to_complete),
  };
}

/** Maps one `clientMilestones` result row to the port's shape. */
export function toMilestoneRow(r: Record<string, unknown>): ClientMilestoneRow {
  return {
    clientId: String(asNum(r.tenant_id)), milestoneId: String(asText(r.milestone_id)), milestone: asText(r.milestone) ?? "Unnamed milestone",
    program: asText(r.program) ?? "", daysAllowed: asNumOrNull(r.days_allowed), month: String(r.month),
    onTime: asNum(r.on_time), late: asNum(r.late), notCompleted: asNum(r.not_completed), legacy: asNum(r.legacy),
    onTimeDays: asNum(r.on_time_days), lateDays: asNum(r.late_days),
  };
}

let cached: Mapping | null | undefined;
function loadMapping(): Mapping | null {
  if (cached !== undefined) return cached;
  try {
    cached = mappingSchema.parse(JSON.parse(readFileSync(process.env.BQ_MAPPING_FILE ?? "config/bigquery-mapping.json", "utf8")));
  } catch {
    cached = null;
  }
  return cached;
}

// Identifiers come from trusted config but are still validated before interpolation.
const ident = (s: string) => {
  if (!/^[A-Za-z0-9_.\-`]+$/.test(s)) throw new Error(`Unsafe BigQuery identifier in mapping: ${s}`);
  return s;
};

async function query<T>(sql: string): Promise<T[]> {
  const bq = await bigQueryClient(process.env.BQ_PROJECT_ID);
  const [rows] = await bq.query({ query: sql });
  return rows as T[];
}

export const bigqueryAnalytics: AnalyticsPort = {
  kind: "bigquery",

  async listClients() {
    const m = loadMapping()?.clients;
    if (!m) {
      const cfg = bqConfig();
      if (!cfg || cfg.tenants.length === 0) return unavailable("Set BQ_PROJECT_ID and BQ_TENANT_IDS, or fill in `clients` in the BigQuery mapping file.");
      const rows = await runQuery(cfg, "clients", cfg.tenants);
      const data: ClientSummary[] = rows.map((r) => ({
        id: String(asNum(r.id)), name: String(r.name), industry: "Unknown", csmEmail: "", csmName: "",
        axonifyTenantId: String(asNum(r.id)), salesforceAccountId: null,
      }));
      return { status: "ok", data, source: "bigquery", asOf: new Date().toISOString() };
    }
    const c = m.columns;
    const rows = await query<Record<string, string | null>>(
      `SELECT ${Object.values(c).map(ident).join(", ")} FROM ${ident(m.table)}`,
    );
    const data: ClientSummary[] = rows.map((r) => ({
      id: String(r[c.id]), name: String(r[c.name]), industry: String(r[c.industry] ?? "Unknown"),
      csmEmail: String(r[c.csmEmail] ?? ""), csmName: String(r[c.csmName] ?? ""),
      axonifyTenantId: r[c.axonifyTenantId] ?? null, salesforceAccountId: r[c.salesforceAccountId] ?? null,
    }));
    return { status: "ok", data, source: "bigquery", asOf: new Date().toISOString() };
  },

  async getClientPeriodRows(clientIds) {
    const m = loadMapping()?.clientPeriod;
    if (!m) {
      const cfg = bqConfig();
      if (!cfg || cfg.tenants.length === 0) return unavailable("Set BQ_PROJECT_ID and BQ_TENANT_IDS, or fill in `clientPeriod` in the BigQuery mapping file.");
      const tenants = clientIds?.length ? clientIds.map(Number).filter(Number.isInteger) : cfg.tenants;
      const rows = await runQuery(cfg, "clientPeriod", tenants);
      const data: ClientPeriodRow[] = rows.map((r) => ({
        clientId: String(asNum(r.tenant_id)), period: String(r.period), registeredUsers: asNum(r.registered_users), activeUsers: asNum(r.active_users),
        trainingUsers: asNum(r.training_users), knowledgeLearners: asNum(r.knowledge_learners),
        avgKnowledge: r.avg_knowledge == null ? null : Math.min(1, asNum(r.avg_knowledge) / 100), retainedUsers: asNum(r.retained_users),
        previousActiveUsers: asNum(r.previous_active_users), sessions: asNum(r.sessions), featuresAvailable: 0, featuresUsed: 0,
      }));
      return { status: "ok", data, source: "bigquery", asOf: new Date().toISOString() };
    }
    const c = m.columns;
    const select = (Object.keys(c) as (keyof typeof c)[]).map((k) => `${ident(c[k])} AS ${k}`).join(", ");
    const where = clientIds?.length ? `WHERE ${ident(c.clientId)} IN UNNEST(@ids)` : "";
    const bq = await bigQueryClient(process.env.BQ_PROJECT_ID);
    const [rows] = await bq.query({
      query: `SELECT ${select} FROM ${ident(m.table)} ${where}`,
      params: clientIds?.length ? { ids: clientIds } : undefined,
    });
    return { status: "ok", data: rows as ClientPeriodRow[], source: "bigquery", asOf: new Date().toISOString() };
  },

  async getClientMonthRows(clientIds) {
    const cfg = bqConfig();
    if (!cfg || cfg.tenants.length === 0) return unavailable("Set BQ_PROJECT_ID and BQ_TENANT_IDS to read monthly feature usage.");
    const tenants = clientIds?.length ? clientIds.map(Number).filter(Number.isInteger) : cfg.tenants;
    const rows = await runQuery(cfg, "clientMonthly", tenants);
    return { status: "ok", data: rows.map(toMonthRow), source: "bigquery", asOf: new Date().toISOString() };
  },

  async getClientPathRows(clientIds) {
    const cfg = bqConfig();
    if (!cfg || cfg.tenants.length === 0) return unavailable("Set BQ_PROJECT_ID and BQ_TENANT_IDS to read assigned paths.");
    const tenants = clientIds?.length ? clientIds.map(Number).filter(Number.isInteger) : cfg.tenants;
    const rows = await runQuery(cfg, "clientPaths", tenants);
    return { status: "ok", data: rows.map(toPathRow), source: "bigquery", asOf: new Date().toISOString() };
  },

  async getClientMilestoneRows(clientIds) {
    const cfg = bqConfig();
    if (!cfg || cfg.tenants.length === 0) return unavailable("Set BQ_PROJECT_ID and BQ_TENANT_IDS to read milestones.");
    const tenants = clientIds?.length ? clientIds.map(Number).filter(Number.isInteger) : cfg.tenants;
    const rows = await runQuery(cfg, "clientMilestones", tenants);
    return { status: "ok", data: rows.map(toMilestoneRow), source: "bigquery", asOf: new Date().toISOString() };
  },

  async getTeamTree() {
    return unavailable("Team hierarchy is not yet mapped to a BigQuery reporting table.");
  },
  async getUsers() {
    return unavailable("User-level data is not yet mapped to a BigQuery reporting table.");
  },
  async getSourceCoverage() {
    return unavailable("Source coverage / freshness is not yet mapped to a BigQuery reporting table.");
  },
};
