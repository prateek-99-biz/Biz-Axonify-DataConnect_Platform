import "server-only";
import { db } from "@/server/db";
import { getAdapters } from "@/server/data";
import { HttpError } from "@/server/auth/guard";
import { isSalesforceOnlyId } from "@/lib/salesforce-only";
import { salesforceOnlyClients } from "./salesforce-accounts";

/**
 * The unified client dimension (Salesforce Account ID <-> Axonify Tenant ID) is application-owned in Postgres.
 * Rows are created lazily from the analytics client list the first time a note/task is attached.
 */
export async function ensureClientMapping(clientId: string) {
  const existing = await db.clientMapping.findUnique({ where: { id: clientId } });
  if (existing) return existing;
  // Salesforce-only accounts (SF- IDs) take notes and tasks too, though they are not in the analytics client list.
  let c;
  if (isSalesforceOnlyId(clientId)) c = (await salesforceOnlyClients()).find((x) => x.id === clientId);
  else {
    const res = await getAdapters().analytics.listClients();
    if (res.status !== "ok") throw new HttpError(503, res.reason);
    c = res.data.find((x) => x.id === clientId);
  }
  if (!c) throw new HttpError(404, "Unknown client");
  return db.clientMapping.create({
    data: {
      id: c.id, displayName: c.name, industry: c.industry, csmEmail: c.csmEmail,
      axonifyTenantId: c.axonifyTenantId, salesforceAccountId: c.salesforceAccountId,
    },
  });
}
