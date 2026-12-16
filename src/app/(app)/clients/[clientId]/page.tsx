import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePagePermission } from "@/server/auth/guard";
import { can } from "@/server/auth/rbac";
import { getAdapters } from "@/server/data";
import { db } from "@/server/db";
import { loadContext, type SearchParams } from "@/server/services/context";
import { buildPortfolio, DECLINE_THRESHOLD } from "@/server/services/portfolio";
import { buildClientHeadline } from "@/server/services/attention";
import { aggregate, comparable, contributingFactor, delta, lowActivity } from "@/server/metrics/calculations";
import { isMonth, periodChoices, periodKey, periodLabel, previousPeriod, quartersIn, yearAgo } from "@/server/metrics/period";
import { monthsIn, quarterOfMonth } from "@/server/metrics/features";
import { PathsMilestones } from "@/components/internal/paths-milestones";
import { LiveNotice } from "@/components/internal/live-notice";
import { ClientPeriodPicker } from "@/components/filters/client-period-picker";
import { Badge, Card, CardHeader, EmptyState, SourceUnavailable } from "@/components/ui/primitives";
import { KpiCard } from "@/components/ui/kpi";
import { ClientHeadlineCard } from "@/components/dashboard/client-headline";
import { PeriodNotice } from "@/components/internal/period-notice";
import { SampleNotice } from "@/components/internal/sample-notice";
import { isSampleId } from "@/lib/sample-accounts";
import { RiskBadge } from "@/components/ui/risk-badge";
import { CompareBars, TrendChart } from "@/components/charts/charts";
import { DataTable, type TableRow } from "@/components/tables/data-table";
import { TeamTree } from "@/components/tables/team-tree";
import { NotesTasks } from "@/components/tables/notes-tasks";
import { SalesforceOnlyBadge, SalesforceOnlyNotice } from "@/components/internal/salesforce-only";
import { salesforceOnlyClients } from "@/server/services/salesforce-accounts";
import { isSalesforceOnlyId } from "@/lib/salesforce-only";
import type { ClientSummary } from "@/server/data/ports";
import type { SessionUser } from "@/server/auth";
import { cn, fmtNumber, fmtPct, fmtHealth } from "@/lib/utils";
import { humanize, lifecycleLabel } from "@/lib/labels";

// Team, user and engagement detail is not in the refreshed summaries; Client Dashboards has it.
const DETAIL_TABS: ReadonlySet<string> = new Set(["teams", "users", "engagement"]);

const TABS = [
  ["overview", "Overview"], ["paths", "Paths & Milestones"], ["teams", "Teams"], ["users", "Users"], ["engagement", "Engagement"], ["commercial", "Contract & Renewals"], ["activity", "Notes & Tasks"],
] as const;

export default async function ClientPage({ params, searchParams }: { params: Promise<{ clientId: string }>; searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("clients:read");
  const { clientId } = await params;
  const sp = await searchParams;
  // Opens on the last 30 days; a quarter or a year is chosen on the page (see loadContext's `live`).
  const loaded = await loadContext(sp, { live: true });
  if (!loaded.ok) return <SourceUnavailable reason={loaded.reason} />;
  const { ctx } = loaded;
  if (isSalesforceOnlyId(clientId)) {
    const account = (await salesforceOnlyClients()).find((c) => c.id === clientId);
    if (!account) notFound();
    return <SalesforceOnlyClient client={account} user={user} sp={sp} period={periodKey(ctx.filters.period)} />;
  }
  const client = ctx.clients.find((c) => c.id === clientId);
  if (!client) notFound();

  const f = ctx.filters;
  const { analytics, crm } = getAdapters();
  // Tabs that would only show "unavailable" are left out, so every tab on the page works.
  const visibleTabs = analytics.kind === "synced" ? TABS.filter(([k]) => !DETAIL_TABS.has(k)) : TABS;
  const tab = visibleTabs.find(([k]) => k === (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab))?.[0] ?? "overview";
  const monthView = isMonth(f.period);
  // A month is read from the monthly rows (Axonify's 30-day snapshots), a quarter or a year from the quarterly ones.
  const periodRows = monthView ? ctx.monthRows : ctx.rows;
  const rows = periodRows.filter((r) => r.clientId === clientId);
  const quarterRows = ctx.rows.filter((r) => r.clientId === clientId);
  const urlPeriod = Array.isArray(sp.period) ? sp.period[0] : sp.period;
  const live = monthView && periodKey(f.period) === ctx.liveMonth;
  const label = live ? "Last 30 days" : periodLabel(f.period);
  const cur = quartersIn(f.period);
  const prev = quartersIn(previousPeriod(f.period));
  const m = aggregate(rows, cur);
  // Blanked on participation and health where worked out another way (quarters before the monthly data): see comparable.
  const mPrev = comparable(m, aggregate(rows, prev));
  const mYa = comparable(m, aggregate(rows, quartersIn(yearAgo(f.period))));
  const hasData = rows.some((r) => cur.includes(r.period));
  const snapshotQuarter = monthView ? quarterOfMonth(periodKey(f.period)) : f.period.quarter ? periodKey(f.period) : cur.filter((q) => rows.some((r) => r.period === q)).at(-1);
  const base = `/clients/${clientId}`;
  // The period travels between tabs only when one was chosen, so the default stays "the last 30 days" as months pass.
  const qs = (t: string) => `${base}?${new URLSearchParams({ ...(urlPeriod ? { period: periodKey(f.period) } : {}), tab: t }).toString()}`;

  // Peer benchmark: same industry (excluding this client) and whole portfolio.
  const peerView = buildPortfolio(ctx.clients.filter((c) => c.id !== clientId && c.industry === client.industry), periodRows, { client: null, industry: null, period: f.period });
  const portfolioView = buildPortfolio(ctx.clients, periodRows, { client: null, industry: null, period: f.period });
  const peerMetrics = peerView.kpis.current;
  // With no industry on record the "peers" are simply everyone else, which the portfolio bars already show; with no
  // other client in the industry there are no peers at all, so the peer bars and their legend entry are left out.
  const industryKnown = client.industry !== "Unknown" && peerView.clients.length > 0;

  const trend = [...quarterRows].sort((a, b) => a.period.localeCompare(b.period)).map((r) => {
    const x = aggregate([r], [r.period]);
    return { period: r.period, engagementRate: x.engagementRate, participationRate: x.participationRate, loggedInRate: x.loggedInRate, avgKnowledge: x.avgKnowledge, retentionRate: x.retentionRate, featureAdoption: x.featureAdoption, activeUsers: r.activeUsers, sessions: r.sessions };
  });

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{client.name}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {client.industry !== "Unknown" && <Badge>{client.industry}</Badge>}{client.csmName && <span>CSM: {client.csmName}</span>}
          {client.axonifyTenantId && <span>Axonify tenant: {client.axonifyTenantId}</span>}
          {client.salesforceAccountId && <span>Salesforce account: {client.salesforceAccountId}</span>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <ClientPeriodPicker value={urlPeriod || !ctx.liveMonth ? periodKey(f.period) : ""} {...periodChoices(ctx)} />
        <RiskBadge risk={hasData ? m.risk : "unknown"} />
      </div>
    </div>
  );

  const tabs = (
    <nav aria-label="Client sections" className="glass inline-flex max-w-full flex-wrap gap-1 !rounded-2xl p-1">
      {visibleTabs.map(([k, label]) => (
        <Link key={k} href={qs(k)} aria-current={tab === k ? "page" : undefined}
          className={cn("whitespace-nowrap rounded-full px-4 py-1.5 text-sm transition-all", tab === k ? "bg-brand font-semibold text-navy shadow-[0_6px_18px_-8px_rgb(var(--brand)/0.9)]" : "text-slate-600 hover:bg-slate-100 hover:text-ink")}>{label}</Link>
      ))}
    </nav>
  );

  let body: React.ReactNode;

  if (tab === "commercial") {
    const sfId = client.salesforceAccountId;
    const res = sfId && can(user.role, "commercial:read") ? await crm.getAccount(sfId) : null;
    body = !can(user.role, "commercial:read") ? <SourceUnavailable reason="Your role does not include commercial information." />
      : !sfId ? <SourceUnavailable reason="No Salesforce data has been loaded for this client yet. An admin can import the Salesforce file in Settings." />
      : res?.status === "ok" ? (
        <Card><CardHeader title="Contract" /><dl className="grid gap-3 p-4 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-slate-500">Start</dt><dd>{res.data.contractStart ?? "—"}</dd></div>
          <div><dt className="text-xs text-slate-500">End</dt><dd>{res.data.contractEnd ?? "—"}</dd></div>
          <div><dt className="text-xs text-slate-500">ARR</dt><dd>{res.data.arr == null ? "—" : `${res.data.currency ? `${res.data.currency} ` : ""}${fmtNumber(res.data.arr)}`}</dd></div></dl></Card>
      ) : <SourceUnavailable reason={res && res.status === "unavailable" ? res.reason : "Unavailable"} />;
  } else if (tab === "paths") {
    // Paths are a snapshot of the latest refresh; milestones follow the period, by month due, up to the refresh.
    const [paths, milestones] = await Promise.all([analytics.getClientPathRows([clientId]), analytics.getClientMilestoneRows([clientId])]);
    const refreshMonth = ctx.asOf.slice(0, 7);
    const months = monthsIn(f.period).filter((x) => x <= refreshMonth);
    body = <PathsMilestones paths={paths} milestones={milestones} months={months} chartTo={months.at(-1) ?? refreshMonth} label={live ? `${periodLabel(f.period)} So Far` : label}
      asOf={ctx.asOf} exportName={`${client.name}-${periodKey(f.period)}`} canExport={can(user.role, "export:csv")} />;
  } else if (!hasData && tab !== "activity") {
    body = <EmptyState title={`No Axonify data for ${label}`}>This client has no records in the selected period. Choose a period the client was live in.</EmptyState>;
  } else if (tab === "overview") {
    const factors = contributingFactor(m, mPrev);
    const participationChange = delta(m.participationRate, mPrev.participationRate);
    body = (
      <div className="space-y-4">
        {live && <LiveNotice period={f.period} asOf={ctx.asOf} />}
        <PeriodNotice label={label} progress={ctx.progress} asOf={ctx.asOf} />
        <ClientHeadlineCard headline={buildClientHeadline({
          risk: m.risk, health: m.healthScore, healthDeltaPts: delta(m.healthScore, mPrev.healthScore).abs, prevLabel: periodLabel(previousPeriod(f.period)),
          factor: factors[0] && mPrev.healthScore != null ? { label: factors[0].label, points: factors[0].points } : null,
          participationPts: participationChange.abs == null ? null : participationChange.abs * 100, declining: !f.inProgress && participationChange.abs != null && participationChange.abs <= DECLINE_THRESHOLD,
          dataCheck: lowActivity(m) ? { active: m.activeUsers, registered: m.registeredUsers } : null,
          renewalDate: client.commercial?.renewalDate ?? null, today: new Date().toISOString().slice(0, 10),
        })} />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <KpiCard label="Registered Users" unit="pct" value={fmtNumber(m.registeredUsers)} vsPrev={delta(m.registeredUsers, mPrev.registeredUsers)} vsYear={delta(m.registeredUsers, mYa.registeredUsers)} />
          <KpiCard label="Training Participation" accent="green" hint="Trained ÷ active users (Axonify's Average Training Participation)" value={fmtPct(m.participationRate)} vsPrev={delta(m.participationRate, mPrev.participationRate)} vsYear={delta(m.participationRate, mYa.participationRate)} />
          <KpiCard label="Average Participation" accent="green" hint="Logged in ÷ active users (Axonify's Average Participation)" value={fmtPct(m.loggedInRate)} vsPrev={delta(m.loggedInRate, mPrev.loggedInRate)} vsYear={delta(m.loggedInRate, mYa.loggedInRate)} />
          <KpiCard label="Knowledge" accent="purple" value={fmtPct(m.avgKnowledge)} vsPrev={delta(m.avgKnowledge, mPrev.avgKnowledge)} vsYear={delta(m.avgKnowledge, mYa.avgKnowledge)} />
          <KpiCard label="Health Score" unit="abs" value={fmtHealth(m.healthScore)} vsPrev={delta(m.healthScore, mPrev.healthScore)} vsYear={delta(m.healthScore, mYa.healthScore)} />
          <KpiCard label="Active Accounts" accent="orange" value={fmtPct(m.engagementRate)} vsPrev={delta(m.engagementRate, mPrev.engagementRate)} vsYear={delta(m.engagementRate, mYa.engagementRate)} />
          <KpiCard label="Retention" value={fmtPct(m.retentionRate)} vsPrev={delta(m.retentionRate, mPrev.retentionRate)} vsYear={delta(m.retentionRate, mYa.retentionRate)} />
          <KpiCard label="Feature Adoption" value={fmtPct(m.featureAdoption)} vsPrev={delta(m.featureAdoption, mPrev.featureAdoption)} vsYear={delta(m.featureAdoption, mYa.featureAdoption)} />
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2"><CardHeader title="Historical Performance" subtitle="All available quarters. Before 2024-Q4 there is no monthly data, so training participation there counts anyone who trained in the quarter and reads higher, and there is no Average Participation." />
            <div className="p-4"><TrendChart data={trend} series={[{ key: "participationRate", label: "Training Participation" }, { key: "loggedInRate", label: "Average Participation" }, { key: "avgKnowledge", label: "Knowledge" }, { key: "engagementRate", label: "Active Accounts" }]} /></div></Card>
          <Card><CardHeader title="What Changed" subtitle={`Weighted contribution to health score vs ${periodLabel(previousPeriod(f.period))}`} />
            <ul className="divide-y divide-line text-sm">
              {mPrev.healthScore == null ? <li className="p-4 text-xs text-slate-500">Health can’t be broken down against {periodLabel(previousPeriod(f.period))}, because knowledge isn’t recorded for it.</li> :
                factors.map((x) => <li key={x.key} className="flex justify-between px-4 py-3"><span>{x.label}</span><span className={cn("tabular-nums", x.points < -0.05 ? "text-critical" : x.points > 0.05 ? "text-brand-ink" : "text-slate-500")}>{x.points > 0 ? "+" : ""}{x.points.toFixed(1)} pts</span></li>)}
            </ul></Card>
        </div>
        <Card><CardHeader title="Peer Benchmark" subtitle={industryKnown ? `This client vs ${client.industry} peers (${peerView.clients.length}) and the whole portfolio (${portfolioView.clients.length}), ${label}` : `This client vs the whole portfolio (${portfolioView.clients.length} clients), ${label}`} />
          <div className="p-4"><CompareBars entities xKey="metric" series={[{ key: "client", label: client.name }, ...(industryKnown ? [{ key: "peers", label: `${client.industry} peers` }] : []), { key: "portfolio", label: "Portfolio" }]}
            data={[
              { metric: "Training Participation", client: m.participationRate, peers: peerMetrics.participationRate, portfolio: portfolioView.kpis.current.participationRate },
              { metric: "Average Participation", client: m.loggedInRate, peers: peerMetrics.loggedInRate, portfolio: portfolioView.kpis.current.loggedInRate },
              { metric: "Knowledge", client: m.avgKnowledge, peers: peerMetrics.avgKnowledge, portfolio: portfolioView.kpis.current.avgKnowledge },
              { metric: "Active Accounts", client: m.engagementRate, peers: peerMetrics.engagementRate, portfolio: portfolioView.kpis.current.engagementRate },
              { metric: "Retention", client: m.retentionRate, peers: peerMetrics.retentionRate, portfolio: portfolioView.kpis.current.retentionRate },
              { metric: "Adoption", client: m.featureAdoption, peers: peerMetrics.featureAdoption, portfolio: portfolioView.kpis.current.featureAdoption },
            ].filter((d) => d.client != null || d.peers != null || d.portfolio != null)} /></div></Card>
      </div>
    );
  } else if (tab === "teams" || tab === "users" || tab === "engagement") {
    if (!snapshotQuarter) {
      body = <EmptyState title="No quarter selected" />;
    } else {
      const teams = await analytics.getTeamTree(clientId, snapshotQuarter);
      if (teams.status !== "ok") body = <SourceUnavailable reason={teams.reason} />;
      else if (tab === "teams") {
        body = <Card><CardHeader title="Team Hierarchy" subtitle={`${periodLabel({ year: Number(snapshotQuarter.slice(0, 4)), quarter: Number(snapshotQuarter[6]) as 1 })} snapshot · expand regions to see teams`} />
          {teams.data.length === 0 ? <EmptyState title="No team hierarchy available" /> : <TeamTree nodes={teams.data} />}</Card>;
      } else if (tab === "users") {
        const users = await analytics.getUsers(clientId, snapshotQuarter);
        if (users.status !== "ok") body = <SourceUnavailable reason={users.reason} />;
        else {
          const names = new Map(teams.data.map((t) => [t.id, t.name]));
          const counts = users.data.reduce<Record<string, number>>((a, u) => ({ ...a, [u.lifecycle]: (a[u.lifecycle] ?? 0) + 1 }), {});
          const tr: TableRow[] = users.data.map((u) => ({ id: u.id, cells: {
            name: { v: u.displayName }, team: { v: names.get(u.teamId) ?? u.teamId }, lifecycle: { v: lifecycleLabel(u.lifecycle), node: <Badge tone={u.lifecycle === "active" || u.lifecycle === "new" ? "good" : u.lifecycle === "at_risk" ? "warn" : "neutral"}>{lifecycleLabel(u.lifecycle)}</Badge> },
            registered: { v: u.registeredAt.slice(0, 10) }, last: { v: u.lastActiveAt?.slice(0, 10) ?? null }, sessions: { v: u.sessionsInPeriod },
          } }));
          body = (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs">{Object.entries(counts).map(([k, v]) => <Badge key={k} tone="neutral">{humanize(k)}: {v}</Badge>)}</div>
              <Card><CardHeader title="Users" subtitle={`${users.source === "mock" ? "Mock adapter returns a sample of up to 25 users per team. " : ""}Lifecycle bands are provisional.`} />
                <DataTable canExport={can(user.role, "export:csv")} exportName={`${client.name}-users-${snapshotQuarter}`}
                  columns={[{ key: "name", header: "User" }, { key: "team", header: "Team" }, { key: "lifecycle", header: "Lifecycle" }, { key: "registered", header: "Registered" }, { key: "last", header: "Last Active" }, { key: "sessions", header: "Sessions", align: "right" }]} rows={tr} /></Card>
            </div>
          );
        }
      } else {
        const leaves = teams.data.filter((n) => !teams.data.some((x) => x.parentId === n.id));
        body = (
          <div className="grid gap-4 xl:grid-cols-2">
            <Card><CardHeader title="Active Users and Sessions" subtitle="Quarterly" /><div className="p-4"><TrendChart format="number" data={trend} series={[{ key: "activeUsers", label: "Active Users" }, { key: "sessions", label: "Sessions" }]} /></div></Card>
            <Card><CardHeader title="Active Accounts by Team" subtitle={`Active ÷ registered, ${snapshotQuarter}`} /><div className="p-4"><CompareBars xKey="team" data={leaves.map((l) => ({ team: l.name, engagement: l.registeredUsers ? l.activeUsers / l.registeredUsers : null }))} series={[{ key: "engagement", label: "Engagement" }]} /></div></Card>
          </div>
        );
      }
    }
  } else {
    const [notes, tasks] = await Promise.all([
      db.note.findMany({ where: { clientId }, orderBy: { createdAt: "desc" }, take: 50, include: { author: true } }),
      db.task.findMany({ where: { clientId }, orderBy: [{ status: "asc" }, { dueDate: "asc" }], take: 50, include: { owner: true } }),
    ]);
    body = (
      <div className="space-y-6">
        <NotesTasks clientId={clientId} canWrite={can(user.role, "clients:tasks:write")}
          notes={notes.map((n) => ({ id: n.id, body: n.body, author: n.author.name ?? n.author.email, createdAt: n.createdAt.toISOString() }))}
          tasks={tasks.map((t) => ({ id: t.id, title: t.title, detail: t.detail, priority: t.priority, status: t.status, dueDate: t.dueDate?.toISOString() ?? null, owner: t.owner?.name ?? t.owner?.email ?? null }))} />
      </div>
    );
  }

  // Only this client's own Salesforce row matters here, so the note goes once its real row is imported.
  const sampleNote = <SampleNotice count={isSampleId(client.salesforceAccountId) ? 1 : 0} canRemove={can(user.role, "settings:manage")} />;
  return <div className="space-y-4">{header}{sampleNote}{tabs}{body}</div>;
}

const SF_TABS = [["commercial", "Contract & Renewals"], ["activity", "Notes & Tasks"]] as const;

/**
 * A Salesforce-only account (ID starting SF-) has contract data and nothing from Axonify, so its page has only the two
 * tabs that need no usage: the contract, and notes and tasks.
 */
async function SalesforceOnlyClient({ client, user, sp, period }: { client: ClientSummary; user: SessionUser; sp: SearchParams; period: string }) {
  const tab = SF_TABS.find(([k]) => k === (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab))?.[0] ?? "commercial";
  const qs = (t: string) => `/clients/${client.id}?${new URLSearchParams({ ...(sp.period ? { period } : {}), tab: t }).toString()}`;
  const c = client.commercial;
  const today = new Date().toISOString().slice(0, 10);
  const days = c?.renewalDate ? Math.round((Date.parse(`${c.renewalDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
  const field = (label: string, value: React.ReactNode) => <div><dt className="text-xs text-slate-500">{label}</dt><dd>{value ?? "—"}</dd></div>;

  let body: React.ReactNode;
  if (tab === "commercial") {
    body = !can(user.role, "commercial:read") ? <SourceUnavailable reason="Your role does not include commercial information." /> : (
      <Card><CardHeader title="Contract" subtitle="From the Salesforce account file loaded in Settings" />
        <dl className="grid gap-3 p-4 text-sm sm:grid-cols-3">
          {field("Start", c?.contractStart)}
          {field("Renewal", c?.renewalDate ? `${c.renewalDate}${days != null && days >= 0 ? ` (in ${days} day${days === 1 ? "" : "s"})` : days != null ? " (passed)" : ""}` : null)}
          {field("Annual Value", c?.licenseValue == null ? null : `${c.currency} ${fmtNumber(c.licenseValue)}`)}
          {field("Licences", c?.licenses == null ? null : fmtNumber(c.licenses))}
          {field("Region", c?.region)}
          {field("CSM", client.csmName || null)}
        </dl></Card>
    );
  } else {
    const [notes, tasks] = await Promise.all([
      db.note.findMany({ where: { clientId: client.id }, orderBy: { createdAt: "desc" }, take: 50, include: { author: true } }),
      db.task.findMany({ where: { clientId: client.id }, orderBy: [{ status: "asc" }, { dueDate: "asc" }], take: 50, include: { owner: true } }),
    ]);
    body = (
      <NotesTasks clientId={client.id} canWrite={can(user.role, "clients:tasks:write")}
        notes={notes.map((n) => ({ id: n.id, body: n.body, author: n.author.name ?? n.author.email, createdAt: n.createdAt.toISOString() }))}
        tasks={tasks.map((t) => ({ id: t.id, title: t.title, detail: t.detail, priority: t.priority, status: t.status, dueDate: t.dueDate?.toISOString() ?? null, owner: t.owner?.name ?? t.owner?.email ?? null }))} />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{client.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {client.industry !== "Unknown" && <Badge>{client.industry}</Badge>}{client.csmName && <span>CSM: {client.csmName}</span>}
            <span>Client ID: {client.id}</span>
            {client.salesforceAccountId && <span>Salesforce account: {client.salesforceAccountId}</span>}
          </div>
        </div>
        <SalesforceOnlyBadge />
      </div>
      <SalesforceOnlyNotice />
      <nav aria-label="Client sections" className="glass inline-flex max-w-full flex-wrap gap-1 !rounded-2xl p-1">
        {SF_TABS.map(([k, label]) => (
          <Link key={k} href={qs(k)} aria-current={tab === k ? "page" : undefined}
            className={cn("whitespace-nowrap rounded-full px-4 py-1.5 text-sm transition-all", tab === k ? "bg-brand font-semibold text-navy shadow-[0_6px_18px_-8px_rgb(var(--brand)/0.9)]" : "text-slate-600 hover:bg-slate-100 hover:text-ink")}>{label}</Link>
        ))}
      </nav>
      {body}
    </div>
  );
}
