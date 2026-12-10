import "server-only";
import { db } from "@/server/db";
import { cached, clearCache, SNAPSHOT_STALE_MS, SNAPSHOT_TTL_MS } from "@/server/cache";
import { getAdapters } from "@/server/data";
import { fromDb, type SalesforceRow } from "@/server/data/salesforce-overlay";
import type { ClientSummary } from "@/server/data/ports";
import { parseAccounts, toCsv, type AccountInput } from "@/lib/salesforce-accounts";
import { buildSampleAccounts, isSampleId, SAMPLE_PREFIX } from "@/lib/sample-accounts";
import { SF_ONLY_PREFIX } from "@/lib/salesforce-only";

export interface ImportResult { imported: number; blank: number; errors: string[] }

const toData = (r: AccountInput) => ({
  clientName: r.clientName, salesforceAccountId: r.salesforceAccountId, industry: r.industry, region: r.region, csmName: r.csmName, csmEmail: r.csmEmail,
  licenses: r.licenses, licenseValue: r.licenseValue, currency: r.currency,
  contractStart: r.contractStart ? new Date(`${r.contractStart}T00:00:00Z`) : null,
  renewalDate: r.renewalDate ? new Date(`${r.renewalDate}T00:00:00Z`) : null,
});

/** Saves every valid row (a row replaces that client's earlier one, blanks included) and reports the rest. Rows missing from the file are left alone. */
export async function importAccounts(text: string): Promise<ImportResult> {
  const clients = await getAdapters().analytics.listClients();
  const parsed = parseAccounts(text, clients.status === "ok" ? new Set(clients.data.map((c) => c.id)) : undefined);
  const errors = [...parsed.errors];
  const outcomes = await Promise.allSettled(parsed.rows.map((r) => db.salesforceAccount.upsert({ where: { clientId: r.clientId }, create: { clientId: r.clientId, ...toData(r) }, update: toData(r) })));
  let imported = 0;
  outcomes.forEach((o, i) => {
    if (o.status === "fulfilled") imported++;
    else errors.push(`Client ${parsed.rows[i].clientId}: could not be saved. The salesforce_account_id may already belong to another client.`);
  });
  if (imported) clearCache("snap:");
  return { imported, blank: parsed.blank, errors };
}

/** A Salesforce-only row as a client: contract data, no Axonify tenant, flagged so pages can label it and leave it out of usage. */
export function toSalesforceOnlyClient(a: SalesforceRow): ClientSummary {
  return {
    id: a.clientId, name: a.clientName || a.clientId, industry: a.industry || "Unknown", csmEmail: a.csmEmail ?? "", csmName: a.csmName ?? "",
    axonifyTenantId: null, salesforceAccountId: a.salesforceAccountId, salesforceOnly: true,
    commercial: { licenses: a.licenses, licenseValue: a.licenseValue, currency: a.currency, region: a.region, contractStart: a.contractStart, renewalDate: a.renewalDate },
  };
}

/**
 * Every Salesforce-only account, by name. Kept out of the analytics client list on purpose: only the commercial pages
 * (Clients, Client 360, Renewals, My Accounts, Internal Home, CSM Portfolio, search) call this and add them.
 */
export function salesforceOnlyClients(): Promise<ClientSummary[]> {
  return cached("snap:sfonly", SNAPSHOT_TTL_MS, async () => {
    try {
      const rows = await db.salesforceAccount.findMany({ where: { clientId: { startsWith: SF_ONLY_PREFIX } } });
      return rows.map((r) => toSalesforceOnlyClient(fromDb(r))).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return []; // No database (mock mode) or the column is not migrated yet: no Salesforce-only accounts.
    }
  }, SNAPSHOT_STALE_MS);
}

export interface ListedAccount {
  id: string;
  name: string;
  salesforceOnly: boolean;
  /** What is loaded for this client, or null when the import has never given it a row. */
  account: SalesforceRow | null;
  updatedAt: Date | null;
}

/** Every client (Axonify clients, then Salesforce-only accounts, each by name) with its loaded row. The CSV and the Settings view share it. */
export async function listedAccounts(): Promise<ListedAccount[]> {
  const [clients, stored] = await Promise.all([getAdapters().analytics.listClients(), db.salesforceAccount.findMany()]);
  const byId = new Map(stored.map((s) => [s.clientId, s]));
  const tenants = clients.status === "ok" ? clients.data.map((c) => ({ id: c.id, name: c.name })) : [...byId.keys()].filter((id) => !id.startsWith(SF_ONLY_PREFIX)).map((id) => ({ id, name: "" }));
  const sfOnly = stored.filter((s) => s.clientId.startsWith(SF_ONLY_PREFIX)).map((s) => ({ id: s.clientId, name: s.clientName ?? "" })).sort((a, b) => a.name.localeCompare(b.name));
  return [...tenants, ...sfOnly].map(({ id, name }) => {
    const s = byId.get(id);
    return { id, name, salesforceOnly: id.startsWith(SF_ONLY_PREFIX), account: s ? fromDb(s) : null, updatedAt: s?.updatedAt ?? null };
  });
}

/** The template and the export are the same file: every client, then every Salesforce-only account, with whatever has been loaded filled in. */
export async function accountsCsv(): Promise<string> {
  return toCsv((await listedAccounts()).map(({ id, name, account: a }) => {
    return {
      client_id: id, client_name: name, salesforce_account_id: a?.salesforceAccountId, industry: a?.industry, region: a?.region,
      csm_name: a?.csmName, csm_email: a?.csmEmail, licenses: a?.licenses, license_value: a?.licenseValue, currency: a?.currency,
      contract_start: a?.contractStart, renewal_date: a?.renewalDate,
    };
  }));
}

export async function accountsSummary() {
  const [count, latest] = await Promise.all([db.salesforceAccount.count(), db.salesforceAccount.findFirst({ orderBy: { updatedAt: "desc" }, select: { updatedAt: true } })]);
  return { count, updatedAt: latest?.updatedAt ?? null };
}

/** Counts the made-up rows. Cached briefly because internal pages ask on every view; cleared whenever rows change. */
export function sampleCount(): Promise<number> {
  return cached("snap:sample", SNAPSHOT_TTL_MS, () => db.salesforceAccount.count({ where: { salesforceAccountId: { startsWith: SAMPLE_PREFIX } } }), SNAPSHOT_STALE_MS);
}

/** Fills every client that has no real Salesforce row with made-up data. A client with a real row is left alone. */
export async function loadSampleAccounts(): Promise<{ loaded: number; skipped: number }> {
  const clients = await getAdapters().analytics.listClients();
  if (clients.status !== "ok") return { loaded: 0, skipped: 0 };
  const existing = await db.salesforceAccount.findMany({ select: { clientId: true, salesforceAccountId: true } });
  const real = new Set(existing.filter((e) => !isSampleId(e.salesforceAccountId)).map((e) => e.clientId));
  // Licences follow each client's latest registered users, so utilization looks sensible.
  const periods = await db.syncClientPeriod.findMany({ select: { clientId: true, period: true, registeredUsers: true } });
  const users = new Map<string, { period: string; n: number }>();
  for (const r of periods) { const cur = users.get(r.clientId); if (!cur || r.period > cur.period) users.set(r.clientId, { period: r.period, n: r.registeredUsers }); }
  const all = buildSampleAccounts(clients.data.map((c) => ({ id: c.id, name: c.name, users: users.get(c.id)?.n })), new Date().toISOString().slice(0, 10));
  const rows = all.filter((r) => !real.has(r.clientId));
  await Promise.all(rows.map((r) => db.salesforceAccount.upsert({ where: { clientId: r.clientId }, create: { clientId: r.clientId, ...toData(r) }, update: toData(r) })));
  clearCache("snap:");
  return { loaded: rows.length, skipped: all.length - rows.length };
}

/** Deletes only the made-up rows, identified by their MOCK-SF- prefix. Real rows are never touched. */
export async function removeSampleAccounts(): Promise<number> {
  const r = await db.salesforceAccount.deleteMany({ where: { salesforceAccountId: { startsWith: SAMPLE_PREFIX } } });
  if (r.count) clearCache("snap:");
  return r.count;
}
