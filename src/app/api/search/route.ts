import { NextResponse } from "next/server";
import { requirePermission, toResponse } from "@/server/auth/guard";
import { getAdapters } from "@/server/data";
import { salesforceOnlyClients } from "@/server/services/salesforce-accounts";

export async function GET(req: Request) {
  try {
    await requirePermission("clients:read");
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100);
    const [res, sfOnly] = await Promise.all([getAdapters().analytics.listClients(), salesforceOnlyClients()]);
    if (res.status !== "ok") return NextResponse.json({ clients: [], unavailable: res.reason });
    // Salesforce-only accounts can be found too; their page shows the contract and notes.
    const clients = [...res.data, ...sfOnly]
      .filter((c) => c.name.toLowerCase().includes(q) || c.industry.toLowerCase().includes(q))
      .slice(0, 8)
      .map(({ id, name, industry }) => ({ id, name, industry }));
    return NextResponse.json({ clients });
  } catch (e) {
    return toResponse(e);
  }
}
