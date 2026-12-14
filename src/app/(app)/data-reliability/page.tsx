import { requirePagePermission } from "@/server/auth/guard";
import { can } from "@/server/auth/rbac";
import { getAdapters } from "@/server/data";
import { loadContext, type SearchParams } from "@/server/services/context";
import { METRIC_DEFINITIONS, RISK_THRESHOLDS, HEALTH_WEIGHTS } from "@/server/metrics/definitions";
import { Badge, Card, CardHeader, SourceUnavailable } from "@/components/ui/primitives";
import { SyncFailure } from "@/components/ui/sync-failure";
import { DataTable, type TableRow } from "@/components/tables/data-table";
import { db } from "@/server/db";
import { fmtNumber } from "@/lib/utils";
import { humanize, statusLabel } from "@/lib/labels";

/** Provisional freshness SLA (hours). Not agreed with the data team. */
const STALE_HOURS = 72;

export default async function ReliabilityPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("reliability:read");
  const loaded = await loadContext(await searchParams);
  const cov = await getAdapters().analytics.getSourceCoverage();
  const runs = await db.syncRun.findMany({ orderBy: { startedAt: "desc" }, take: 10 });

  const clientName = new Map(loaded.ok ? loaded.ctx.clients.map((c) => [c.id, c.name]) : []);
  const now = Date.now();

  let coverageSection: React.ReactNode;
  if (cov.status !== "ok") coverageSection = null; // Per-client coverage is not kept in the refreshed data; the refresh history below is the record.
  else {
    const rows: TableRow[] = cov.data.map((r) => {
      const ageH = r.lastLoadedAt ? (now - Date.parse(r.lastLoadedAt)) / 3.6e6 : null;
      const status = r.lastLoadedAt == null ? "missing" : ageH! > STALE_HOURS ? "stale" : r.expectedRowCount && r.rowCount < r.expectedRowCount ? "incomplete" : "ok";
      const gap = r.expectedRowCount == null ? null : r.expectedRowCount - r.rowCount;
      return { id: `${r.clientId}-${r.source}`, href: `/clients/${r.clientId}`, cells: {
        client: { v: clientName.get(r.clientId) ?? r.clientId }, source: { v: humanize(r.source) },
        loaded: { v: r.lastLoadedAt?.slice(0, 16).replace("T", " ") ?? null }, age: { v: ageH == null ? null : Math.round(ageH), node: ageH == null ? "—" : `${Math.round(ageH)}h` },
        rows: { v: r.rowCount, node: fmtNumber(r.rowCount) }, gap: { v: gap, node: gap == null ? "—" : gap > 0 ? fmtNumber(gap) : "0" },
        status: { v: statusLabel(status), node: <Badge tone={status === "ok" ? "good" : status === "stale" ? "warn" : "critical"}>{statusLabel(status)}</Badge> },
      } };
    });
    const bad = rows.filter((r) => r.cells.status.v !== statusLabel("ok")).length;
    coverageSection = (
      <Card>
        <CardHeader title="Source Coverage by Client" subtitle={`${bad} of ${rows.length} client/source pairs need attention · stale = no load in ${STALE_HOURS}h (provisional SLA) · gap = expected − loaded rows`} />
        <DataTable canExport={can(user.role, "export:csv")} exportName="source-coverage"
          columns={[{ key: "client", header: "Client" }, { key: "source", header: "Source" }, { key: "loaded", header: "Last Loaded (UTC)" }, { key: "age", header: "Age", align: "right" }, { key: "rows", header: "Rows", align: "right" }, { key: "gap", header: "Reconciliation Gap", align: "right" }, { key: "status", header: "Status" }]}
          rows={rows} />
      </Card>
    );
  }

  const unmapped = loaded.ok ? loaded.ctx.clients.filter((c) => !c.salesforceAccountId || !c.axonifyTenantId) : [];

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold tracking-tight">Data Reliability</h1>
        <p className="text-sm text-slate-500">Source: {humanize(cov.source)}{cov.status === "ok" ? ` · as of ${cov.asOf.slice(0, 16).replace("T", " ")} UTC` : ""}</p></div>
      {coverageSection}
      <Card>
        <CardHeader title="Sync History" subtitle="Scheduled refreshes (the nightly task on the refresh computer, or Vercel's daily job) and manual ones. A failed sync keeps the previous data." />
        <ul className="divide-y divide-line text-sm">
          {runs.length === 0 && <li className="p-4 text-xs text-slate-500">No syncs have run yet.</li>}
          {runs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
              <span className="flex items-center gap-2"><Badge tone={r.status === "ok" ? "good" : r.status === "failed" ? "critical" : "warn"}>{statusLabel(r.status)}</Badge>{r.startedAt.toISOString().slice(0, 16).replace("T", " ")} UTC · {r.triggeredBy ?? "—"}</span>
              <span className="max-w-full text-xs text-slate-500 [overflow-wrap:anywhere]">{r.status === "ok" ? `${r.clientCount} clients · ${r.rowCount} rows` : <SyncFailure message={user.role === "ADMIN" ? (r.message ?? "") : null} triggeredBy={r.triggeredBy} />}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Client Key Mapping" subtitle="Salesforce Account ID ↔ Axonify Tenant ID" />
        {unmapped.length === 0 ? <p className="p-4 text-sm text-slate-500">All clients have both identifiers.</p> : (
          <ul className="divide-y divide-line text-sm">
            {unmapped.map((c) => <li key={c.id} className="flex justify-between px-4 py-2"><span>{c.name}</span>
              <Badge tone="warn">{!c.salesforceAccountId ? "Missing Salesforce Account ID" : "Missing Axonify Tenant ID"}</Badge></li>)}
          </ul>)}
      </Card>
      <Card>
        <div id="definitions" />
        <CardHeader title="Metric Definitions" subtitle="Shared by every page. Health, participation and knowledge follow the Power BI report; other metrics stay provisional until approved by Biz Group." />
        <ul className="divide-y divide-line">
          {METRIC_DEFINITIONS.map((d) => (
            <li key={d.key} className="px-4 py-3 text-sm">
              <div className="flex items-center gap-2"><span className="font-medium">{d.name}</span><Badge tone={d.status === "approved" ? "good" : "warn"}>{statusLabel(d.status)}</Badge></div>
              <p className="mt-0.5 text-xs text-slate-500">{d.description}</p>
              <p className="mt-1 text-xs"><span className="font-medium">Formula:</span> {d.formula}</p>
            </li>
          ))}
        </ul>
        <p className="border-t hairline px-4 py-3 text-xs text-slate-500">
          Health weights: participation {HEALTH_WEIGHTS.participation}, knowledge {HEALTH_WEIGHTS.knowledge}. Health bands: Healthy ≥ {RISK_THRESHOLDS.healthy}, Moderate ≥ {RISK_THRESHOLDS.moderate}, At risk ≥ {RISK_THRESHOLDS.atRisk}, otherwise Critical. Quarters are calendar quarters.
        </p>
      </Card>
    </div>
  );
}
