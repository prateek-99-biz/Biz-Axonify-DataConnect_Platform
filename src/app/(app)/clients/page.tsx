import Link from "next/link";
import { requirePagePermission } from "@/server/auth/guard";
import { can } from "@/server/auth/rbac";
import { loadContext, type SearchParams } from "@/server/services/context";
import { buildPortfolio } from "@/server/services/portfolio";
import { salesforceOnlyClients } from "@/server/services/salesforce-accounts";
import { isMonth, periodKey, periodLabel } from "@/server/metrics/period";
import { Badge, Card, CardHeader, EmptyState, SourceUnavailable } from "@/components/ui/primitives";
import { RiskBadge } from "@/components/ui/risk-badge";
import { SalesforceOnlyBadge } from "@/components/internal/salesforce-only";
import { LiveNotice } from "@/components/internal/live-notice";
import { programSummaries } from "@/server/services/paths-load";
import { DataTable, type TableRow } from "@/components/tables/data-table";
import { fmtNumber, fmtPct, fmtHealth } from "@/lib/utils";
import { riskLabel } from "@/lib/labels";

export default async function ClientsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("clients:read");
  // Opens on the last 30 days; a quarter or a year is chosen under Period (see loadContext's `live`).
  const loaded = await loadContext(await searchParams, { live: true });
  if (!loaded.ok) return <SourceUnavailable reason={loaded.reason} />;
  const { ctx } = loaded;
  const view = buildPortfolio(ctx.clients, ctx.periodRows, ctx.filters, ctx.rows);
  const programs = await programSummaries(ctx.filters.period, ctx.asOf);
  const showPaths = [...programs.values()].some((x) => x.pathCompletion != null);
  const p = periodKey(ctx.filters.period);
  const label = ctx.isLive ? "the last 30 days" : periodLabel(ctx.filters.period);
  // Compare works in quarters: from a month it opens on the saved quarter.
  const compareHref = isMonth(ctx.filters.period) ? "/clients/compare" : `/clients/compare?period=${p}`;
  // Salesforce-only accounts follow the industry filter; picking one Axonify client shows only that client.
  const sfOnly = ctx.filters.client ? [] : (await salesforceOnlyClients()).filter((c) => !ctx.filters.industry || c.industry === ctx.filters.industry);

  // One notice beats the same badge on every row, and a column that reads "Unknown" throughout adds nothing.
  const everyone = [...view.clients.map((c) => c.client), ...view.noDataClients, ...sfOnly];
  const noneMapped = everyone.length > 0 && everyone.every((c) => !c.salesforceAccountId);
  const showIndustry = everyone.some((c) => c.industry !== "Unknown");
  const showCsm = everyone.some((c) => c.csmName);

  const rows: TableRow[] = everyone.length === 0 ? [] : [
    ...view.clients.map((c) => ({
      id: c.client.id,
      href: `/clients/${c.client.id}`,
      cells: {
        name: { v: c.client.name }, industry: { v: c.client.industry }, csm: { v: c.client.csmName },
        users: { v: c.current.registeredUsers, node: fmtNumber(c.current.registeredUsers) },
        engagement: { v: c.current.participationRate, node: fmtPct(c.current.participationRate) },
        loggedIn: { v: c.current.loggedInRate, node: fmtPct(c.current.loggedInRate) },
        paths: { v: programs.get(c.client.id)?.pathCompletion ?? null, node: fmtPct(programs.get(c.client.id)?.pathCompletion ?? null) },
        health: { v: c.current.healthScore, node: fmtHealth(c.current.healthScore) },
        risk: { v: riskLabel(c.risk), node: <RiskBadge risk={c.risk} /> },
        mapped: { v: c.client.salesforceAccountId ? "Mapped" : "No Salesforce account", node: c.client.salesforceAccountId ? <Badge tone="good">Mapped</Badge> : <Badge tone="warn">No Salesforce account</Badge> },
      },
    })),
    ...view.noDataClients.map((c) => ({
      id: c.id, href: `/clients/${c.id}`,
      cells: {
        name: { v: c.name }, industry: { v: c.industry }, csm: { v: c.csmName }, users: { v: null }, engagement: { v: null }, loggedIn: { v: null }, paths: { v: null }, health: { v: null },
        risk: { v: riskLabel("unknown"), node: <RiskBadge risk="unknown" /> },
        mapped: { v: c.salesforceAccountId ? "Mapped" : "No Salesforce account", node: c.salesforceAccountId ? <Badge tone="good">Mapped</Badge> : <Badge tone="warn">No Salesforce account</Badge> },
      },
    })),
    ...sfOnly.map((c) => ({
      id: c.id, href: `/clients/${c.id}`,
      cells: {
        name: { v: c.name }, industry: { v: c.industry }, csm: { v: c.csmName }, users: { v: null }, engagement: { v: null }, loggedIn: { v: null }, paths: { v: null }, health: { v: null },
        risk: { v: "Salesforce Only", node: <SalesforceOnlyBadge /> },
        mapped: { v: c.salesforceAccountId ? "Mapped" : "No Salesforce account", node: c.salesforceAccountId ? <Badge tone="good">Mapped</Badge> : <Badge tone="warn">No Salesforce account</Badge> },
      },
    })),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Client Directory</h1>
          <p className="text-sm text-slate-500">{rows.length} clients{sfOnly.length ? ` (${sfOnly.length} Salesforce only, with no Axonify usage data)` : ""} · metrics for {label}</p>
        </div>
        <Link href={compareHref} className="text-sm underline">Compare Clients</Link>
      </div>
      {ctx.isLive && <LiveNotice period={ctx.filters.period} asOf={ctx.asOf} />}
      {noneMapped && <p role="note" className="glass !rounded-xl px-4 py-2.5 text-xs text-slate-600">No client is linked to a Salesforce account yet, so CRM mapping is hidden from the table.</p>}
      <Card>
        <CardHeader title="Clients" subtitle="Search and sort; open a client for its 360 profile" />
        {rows.length === 0 ? <EmptyState title="No clients match these filters" /> : (
          <DataTable canExport={can(user.role, "export:csv")} exportName={`clients-${p}`}
            columns={[
              { key: "name", header: "Client" }, ...(showIndustry ? [{ key: "industry", header: "Industry" }] : []), ...(showCsm ? [{ key: "csm", header: "CSM" }] : []),
              { key: "users", header: "Users", align: "right" as const }, { key: "engagement", header: "Training Participation", align: "right" as const, hint: "Trained ÷ active users" },
              { key: "loggedIn", header: "Average Participation", align: "right" as const, hint: "Logged in ÷ active users" },
              ...(showPaths ? [{ key: "paths", header: "Path Completion", align: "right" as const, hint: "Completed ÷ assigned over the client's assigned paths (latest refresh)" }] : []),
              { key: "health", header: "Health", align: "right" as const }, { key: "risk", header: "Risk" }, ...(noneMapped ? [] : [{ key: "mapped", header: "CRM Mapping" }]),
            ]} rows={rows} />
        )}
      </Card>
    </div>
  );
}
