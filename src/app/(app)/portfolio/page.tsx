import Link from "next/link";
import { requirePagePermission } from "@/server/auth/guard";
import { can } from "@/server/auth/rbac";
import { loadContext, type SearchParams } from "@/server/services/context";
import { buildPortfolio } from "@/server/services/portfolio";
import { buildAttention } from "@/server/services/attention";
import { delta } from "@/server/metrics/calculations";
import { isMonth, periodKey, periodLabel, previousPeriod, yearAgo } from "@/server/metrics/period";
import { Badge, CALLOUT_WARN, Card, CardHeader, EmptyState, SourceUnavailable } from "@/components/ui/primitives";
import { DeltaChip, KpiCard, KpiStrip } from "@/components/ui/kpi";
import { NeedsAttention } from "@/components/dashboard/needs-attention";
import { PeriodNotice } from "@/components/internal/period-notice";
import { LiveNotice } from "@/components/internal/live-notice";
import { SampleNotice } from "@/components/internal/sample-notice";
import { sampleCount } from "@/server/services/salesforce-accounts";
import { programSummaries } from "@/server/services/paths-load";
import { RiskBadge } from "@/components/ui/risk-badge";
import { CompareBars, TrendChart } from "@/components/charts/charts";
import { DataTable, type TableRow } from "@/components/tables/data-table";
import { cn, fmtNumber, fmtPct, fmtHealth } from "@/lib/utils";
import { humanize, riskLabel } from "@/lib/labels";

export default async function PortfolioPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("portfolio:read");
  // Both are database reads, so start them together. Opens on the last 30 days; a quarter or a year is chosen under Period.
  const [loaded, sample] = await Promise.all([loadContext(await searchParams, { live: true }), sampleCount()]);
  if (!loaded.ok) return <SourceUnavailable reason={loaded.reason} />;
  const { ctx } = loaded;
  const f = ctx.filters;
  const view = buildPortfolio(ctx.clients, ctx.periodRows, f, ctx.rows);
  const { kpis } = view;
  const programs = await programSummaries(f.period, ctx.asOf);
  const label = ctx.isLive ? "Last 30 days" : periodLabel(f.period);
  // Compare works in quarters: from a month it opens on the saved quarter.
  const compareHref = isMonth(f.period) ? "/clients/compare" : `/clients/compare?period=${periodKey(f.period)}`;
  // Feature use is counted by calendar month, so an unfinished month has no adoption figure and the tile is left out.
  const adoptionMissing = isMonth(f.period) && kpis.current.featureAdoption == null;
  const prevLabel = periodLabel(previousPeriod(f.period));
  const yaLabel = periodLabel(yearAgo(f.period));
  const attention = buildAttention(view.clients, new Date().toISOString().slice(0, 10), prevLabel);
  const canExport = can(user.role, "export:csv");

  if (view.scopeClientCount === 0) {
    return <EmptyState title="No clients match these filters">Clear the client or industry filter to see the portfolio.</EmptyState>;
  }
  if (view.clients.length === 0) {
    return <EmptyState title={`No data for ${label}`}>None of the {view.scopeClientCount} clients in scope have records for this period. Choose an earlier period.</EmptyState>;
  }

  const rows: TableRow[] = view.clients.map((c) => ({
    id: c.client.id,
    href: `/clients/${c.client.id}`,
    cells: {
      name: { v: c.client.name },
      industry: { v: c.client.industry },
      csm: { v: c.client.csmName },
      users: { v: c.current.registeredUsers, node: fmtNumber(c.current.registeredUsers) },
      engagement: { v: c.current.participationRate, node: fmtPct(c.current.participationRate) },
      loggedIn: { v: c.current.loggedInRate, node: fmtPct(c.current.loggedInRate) },
      change: { v: c.participationDelta.abs, node: <DeltaChip d={c.participationDelta} /> },
      knowledge: { v: c.current.avgKnowledge, node: fmtPct(c.current.avgKnowledge) },
      retention: { v: c.current.retentionRate, node: fmtPct(c.current.retentionRate) },
      paths: { v: programs.get(c.client.id)?.pathCompletion ?? null, node: fmtPct(programs.get(c.client.id)?.pathCompletion ?? null) },
      milestones: { v: programs.get(c.client.id)?.milestonesOnTime ?? null, node: fmtPct(programs.get(c.client.id)?.milestonesOnTime ?? null) },
      adoption: { v: c.current.featureAdoption, node: fmtPct(c.current.featureAdoption) },
      health: { v: c.current.healthScore, node: fmtHealth(c.current.healthScore) },
      risk: { v: riskLabel(c.risk), node: <RiskBadge risk={c.risk} /> },
      driver: { v: c.topFactor ? `${c.topFactor.label} ${c.topFactor.points > 0 ? "+" : ""}${c.topFactor.points.toFixed(1)}` : null },
    },
  }));

  const csmRows: TableRow[] = view.csmBooks.map((b) => ({
    id: b.csmEmail,
    cells: {
      csm: { v: b.csmName }, clients: { v: b.clients }, users: { v: b.current.registeredUsers, node: fmtNumber(b.current.registeredUsers) },
      engagement: { v: b.current.participationRate, node: fmtPct(b.current.participationRate) },
      loggedIn: { v: b.current.loggedInRate, node: fmtPct(b.current.loggedInRate) },
      health: { v: b.current.healthScore, node: fmtHealth(b.current.healthScore) },
      atRisk: { v: b.atRisk },
    },
  }));

  // Until industries are mapped everything is "Unknown", so the benchmark chart and column would only repeat that word.
  const showIndustry = view.clients.some((c) => c.client.industry !== "Unknown");
  const showCsm = view.clients.some((c) => c.client.csmName);
  // Columns with nothing in them for any client are left out, as Industry and CSM are.
  const showAdoption = view.clients.some((c) => c.current.featureAdoption != null);
  const showDriver = view.clients.some((c) => c.topFactor);
  const showPaths = view.clients.some((c) => programs.get(c.client.id)?.pathCompletion != null);
  const showMilestones = view.clients.some((c) => programs.get(c.client.id)?.milestonesOnTime != null);
  const industryChart =view.industries.map((i) => ({
    industry: i.industry, [label]: i.current.participationRate, [prevLabel]: i.previous.participationRate,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Portfolio Overview</h1>
          <p className="text-sm text-slate-500">
            {label} · {view.clients.length} client{view.clients.length === 1 ? "" : "s"}
            {f.industry ? ` · ${f.industry}` : ""} · compared with {prevLabel} and {yaLabel}
          </p>
        </div>
        <p className="text-xs text-slate-500">Source: {humanize(ctx.source)} · as of {new Date(ctx.asOf).toISOString().slice(0, 16).replace("T", " ")} UTC · <Link href="/metrics" className="underline">What the Metrics Mean</Link></p>
      </div>

      {view.noDataClients.length > 0 && (
        <p role="status" className={cn("glass !rounded-xl px-4 py-2.5 text-xs", CALLOUT_WARN)}>
          {view.noDataClients.length} client{view.noDataClients.length === 1 ? " has" : "s have"} no data for this period and {view.noDataClients.length === 1 ? "is" : "are"} excluded: {view.noDataClients.map((c) => c.name).join(", ")}.
        </p>
      )}

      {ctx.isLive && <LiveNotice period={f.period} asOf={ctx.asOf} extra={adoptionMissing ? "Feature adoption is counted by calendar month, so it shows once the month is over." : undefined} />}
      <PeriodNotice label={periodLabel(f.period)} progress={ctx.progress} asOf={ctx.asOf} />
      <SampleNotice count={sample} canRemove={can(user.role, "settings:manage")} />

      <NeedsAttention attention={attention} scopeCount={view.clients.length} periodLabel={ctx.isLive ? "the last 30 days" : label} periodKey={ctx.isLive ? null : periodKey(f.period)} healthAvailable={kpis.current.healthScore != null} />

      <section aria-label="Headline indicators" className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Training Participation" accent="green" value={fmtPct(kpis.current.participationRate)} hint="Trained ÷ active users, average month (Axonify's Average Training Participation)" vsPrev={delta(kpis.current.participationRate, kpis.previous.participationRate)} vsYear={delta(kpis.current.participationRate, kpis.yearAgo.participationRate)} />
        <KpiCard label="Knowledge" accent="purple" value={fmtPct(kpis.current.avgKnowledge)} hint="Average current knowledge" vsPrev={delta(kpis.current.avgKnowledge, kpis.previous.avgKnowledge)} vsYear={delta(kpis.current.avgKnowledge, kpis.yearAgo.avgKnowledge)} />
        <KpiCard label="Health Score" accent="green" unit="abs" value={fmtHealth(kpis.current.healthScore)} hint="50% participation + 50% knowledge" vsPrev={delta(kpis.current.healthScore, kpis.previous.healthScore)} vsYear={delta(kpis.current.healthScore, kpis.yearAgo.healthScore)} />
        {kpis.current.healthScore == null && (
          <Card className="flex items-center p-5 sm:col-span-2">
            <p className="text-sm text-slate-600">
              Knowledge and Health Score are not available for {label}. Axonify keeps only each learner&rsquo;s current score, so they appear for the months and quarters the dashboard has refreshed in. <Link href="/metrics" className="underline">See what the metrics mean</Link>.
            </p>
          </Card>
        )}
      </section>

      <KpiStrip items={[
        { label: "Registered Users", value: fmtNumber(kpis.current.registeredUsers), vsPrev: delta(kpis.current.registeredUsers, kpis.previous.registeredUsers), unit: "pct" },
        { label: "Active Users", value: fmtNumber(kpis.current.activeUsers), vsPrev: delta(kpis.current.activeUsers, kpis.previous.activeUsers), unit: "pct" },
        { label: "Average Participation", accent: "green", note: "Logged in", noteHint: "Logged in ÷ active users, average month: Axonify's Average Participation. Training Participation above counts only those who also trained.", value: fmtPct(kpis.current.loggedInRate), vsPrev: delta(kpis.current.loggedInRate, kpis.previous.loggedInRate) },
        { label: "Active Accounts", accent: "orange", note: "Low signal", noteHint: "Active means a live account, so this sits near 100% for most clients. Use Participation instead.", value: fmtPct(kpis.current.engagementRate), vsPrev: delta(kpis.current.engagementRate, kpis.previous.engagementRate) },
        { label: "Retention Rate", value: fmtPct(kpis.current.retentionRate), vsPrev: delta(kpis.current.retentionRate, kpis.previous.retentionRate) },
        ...(adoptionMissing ? [] : [{ label: "Feature Adoption", value: fmtPct(kpis.current.featureAdoption), vsPrev: delta(kpis.current.featureAdoption, kpis.previous.featureAdoption) }]),
      ]} />

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Portfolio Trend" subtitle="Quarterly participation, knowledge and active accounts across the clients in scope. Before 2024-Q4 there is no monthly data, so training participation there counts anyone who trained in the quarter and reads higher, and there is no Average Participation." />
          <div className="p-4"><TrendChart data={view.trend} series={[{ key: "participationRate", label: "Training Participation" }, { key: "loggedInRate", label: "Average Participation" }, { key: "avgKnowledge", label: "Knowledge" }, { key: "engagementRate", label: "Active Accounts" }]} /></div>
        </Card>
        <Card>
          <CardHeader title="Account Risk" subtitle="Clients by health band (Healthy 75+, Moderate 60+, At Risk 45+)" />
          {kpis.current.healthScore == null ? <p className="p-4 text-sm text-slate-600">Health bands aren’t available for {label}, because knowledge is only recorded for the months and quarters the dashboard has refreshed in.</p> : <div className="space-y-2 p-4 text-sm">
            {([["critical", "Critical"], ["at_risk", "At Risk"], ["moderate", "Moderate"], ["healthy", "Healthy"]] as const).map(([k, l]) => (
              <div key={k} className="flex items-center justify-between"><RiskBadge risk={k} /><span className="tabular-nums">{view.riskCounts[k]} <span className="text-xs text-slate-400">{l}</span></span></div>
            ))}
          </div>}
          <p className="border-t hairline px-4 py-3 text-xs text-slate-500">Alerts for these clients are listed in the bell at the top of the page.</p>
        </Card>
      </div>

      {showIndustry && (
        <Card>
          <CardHeader title="Industry Benchmark" subtitle={`Training participation by industry, ${label} vs ${prevLabel}`} />
          <div className="p-4"><CompareBars entities data={industryChart} xKey="industry" series={[{ key: label, label }, { key: prevLabel, label: prevLabel }]} /></div>
        </Card>
      )}

      <Card>
        <CardHeader title="Clients" subtitle="Select a client to drill into teams, users and engagement" action={<Link href={compareHref} className="text-xs underline">Compare clients</Link>} />
        <DataTable canExport={canExport} exportName={`portfolio-${periodKey(f.period)}`}
          columns={[
            { key: "name", header: "Client" }, ...(showIndustry ? [{ key: "industry", header: "Industry" }] : []), ...(showCsm ? [{ key: "csm", header: "CSM" }] : []),
            { key: "users", header: "Users", align: "right" as const }, { key: "engagement", header: "Training Participation", align: "right" as const },
            { key: "change", header: `Δ vs ${prevLabel}`, align: "right" as const, hint: "Change in training participation" }, { key: "loggedIn", header: "Average Participation", align: "right" as const, hint: "Logged in ÷ active users" }, { key: "knowledge", header: "Knowledge", align: "right" as const }, { key: "retention", header: "Retention", align: "right" as const },
            ...(showPaths ? [{ key: "paths", header: "Path Completion", align: "right" as const, hint: "Completed ÷ assigned over the client's assigned paths, people assigned in the last 12 months (latest refresh)" }] : []),
            ...(showMilestones ? [{ key: "milestones", header: "Milestones on Time", align: "right" as const, hint: ctx.isLive ? "Milestones due this calendar month so far that were completed on time (milestones are counted by month due)" : "Milestones due in the period that were completed on time" }] : []),
            ...(showAdoption ? [{ key: "adoption", header: "Adoption", align: "right" as const }] : []), { key: "health", header: "Health", align: "right" as const },
            { key: "risk", header: "Risk" }, ...(showDriver ? [{ key: "driver", header: "Main Driver (pts)", hint: "Factor with the largest weighted change in health score" }] : []),
          ]}
          rows={rows} />
      </Card>

      <Card>
        <CardHeader title="CSM Books of Business" subtitle="Clients in scope grouped by owner (CSM ownership is mock data in development)" />
        <DataTable searchable={false} canExport={canExport} exportName={`csm-books-${periodKey(f.period)}`}
          columns={[{ key: "csm", header: "CSM" }, { key: "clients", header: "Clients", align: "right" }, { key: "users", header: "Users", align: "right" }, { key: "engagement", header: "Training Participation", align: "right" }, { key: "loggedIn", header: "Average Participation", align: "right" }, { key: "health", header: "Health", align: "right" }, { key: "atRisk", header: "At Risk / Critical", align: "right" }]}
          rows={csmRows} />
      </Card>
    </div>
  );
}
