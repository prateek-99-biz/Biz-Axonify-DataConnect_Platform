import Link from "next/link";
import { requirePagePermission } from "@/server/auth/guard";
import { can } from "@/server/auth/rbac";
import type { SearchParams } from "@/server/services/context";
import { loadInsights } from "@/server/services/insights-context";
import { usageDrops } from "@/server/services/insights";
import { buildPortfolio, deriveAlerts } from "@/server/services/portfolio";
import { ackedAlertKeys } from "@/server/services/alert-acks";
import { buildWatchlist, type WatchAction } from "@/server/services/accounts";
import { sampleCount } from "@/server/services/salesforce-accounts";
import { isMonth, periodKey, periodLabel } from "@/server/metrics/period";
import { quarterOfMonth } from "@/server/metrics/features";
import { Badge, Card, CardHeader, EmptyState, SourceUnavailable } from "@/components/ui/primitives";
import { KpiStrip } from "@/components/ui/kpi";
import { RiskBadge } from "@/components/ui/risk-badge";
import { DataTable, type TableRow } from "@/components/tables/data-table";
import { AckButton } from "@/components/internal/ack-button";
import { PeriodNotice } from "@/components/internal/period-notice";
import { LiveNotice } from "@/components/internal/live-notice";
import { SampleNotice } from "@/components/internal/sample-notice";
import { cn, fmtPct } from "@/lib/utils";

const ACTION_TONE: Record<WatchAction, "critical" | "warn" | "neutral"> = { Escalate: "critical", Review: "warn", Monitor: "neutral" };
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}`;

export default async function AlertsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("dashboard:internal");
  // Opens on the last 30 days, like the alert bell; a quarter or a year is chosen under Period.
  const loaded = await loadInsights(await searchParams, { live: true });
  if (!loaded.ok) return <SourceUnavailable reason={loaded.reason} />;
  const { ctx, insights } = loaded;
  const period = periodKey(ctx.filters.period);
  const monthly = isMonth(ctx.filters.period);
  const label = ctx.isLive ? "the last 30 days" : periodLabel(ctx.filters.period);
  const unit = monthly ? "month" : "quarter";

  const view = buildPortfolio(ctx.clients, ctx.periodRows, { ...ctx.filters, client: null, industry: null }, ctx.rows);
  const acked = new Set(await ackedAlertKeys(user.id));
  const every = deriveAlerts(view, ctx.filters.period);
  const open = every.filter((a) => !acked.has(a.key));
  const watch = buildWatchlist(view.clients, ctx.periodRows, ctx.filters.period, ctx.filters.inProgress);
  const sample = await sampleCount();
  // Falls are not flagged while less than half the period has data: a few weeks against a whole quarter is not like for
  // like. Nor for an unfinished month, whose feature and Max counts run from the 1st to the refresh day.
  const openMonth = monthly && period === ctx.openMonth;
  const drops = ctx.filters.inProgress || openMonth ? [] : usageDrops(insights.clients);
  const csmOf = new Map(ctx.clients.map((c) => [c.id, c.csmName || "Unassigned"]));

  const rows: TableRow[] = watch.map((w) => ({
    id: w.clientId, href: `/clients/${w.clientId}`,
    cells: {
      account: { v: w.name }, csm: { v: w.csm },
      participation: { v: w.participation, node: fmtPct(w.participation) },
      averageParticipation: { v: w.averageParticipation, node: fmtPct(w.averageParticipation) },
      change: { v: w.changePts, node: <span className="text-critical">{w.changePts == null ? "—" : `${signed(w.changePts)} pts`}</span> },
      knowledge: { v: w.knowledge, node: fmtPct(w.knowledge) },
      streak: { v: w.streak, node: `${w.streak} ${unit}${w.streak === 1 ? "" : "s"}` },
      action: { v: w.action, node: <Badge tone={ACTION_TONE[w.action]}>{w.action}</Badge> },
    },
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Alerts and Watchlist<Badge tone="biz" className="ml-3 align-middle">Internal Only</Badge></h1>
        <p className="mt-1 text-sm text-slate-500">What needs a conversation in {label}, and who to talk to about it</p>
      </div>

      {ctx.isLive && <LiveNotice period={ctx.filters.period} asOf={ctx.asOf} extra="Alerts compare the last 30 days with the month before; cleared alerts come back if the problem is still there in a new month." />}
      <PeriodNotice label={periodLabel(ctx.filters.period)} progress={ctx.progress} asOf={ctx.asOf} />
      <SampleNotice count={sample} canRemove={can(user.role, "settings:manage")} />

      <KpiStrip items={[
        { label: "Open Alerts", value: String(open.length) },
        { label: "Critical", value: String(open.filter((a) => a.severity === "critical").length) },
        { label: "On The Watchlist", value: String(watch.length) },
        ...(insights.hasUsage ? [{ label: "Usage Drops", value: String(drops.length) }] : []),
        { label: "Cleared By You", value: String(every.length - open.length) },
      ]} />

      <Card>
        <CardHeader title="Open Alerts" subtitle="Critical first. Acknowledging clears an alert for you; a new one is raised if the problem returns." />
        {open.length === 0 ? (
          <EmptyState title="No open alerts">Every account is out of the Critical band and none has an uncleared alert in {label}.</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {open.map((a) => (
              <li key={a.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <span className="w-24 shrink-0"><Badge tone={a.severity === "critical" ? "critical" : "warn"}>{a.severity === "critical" ? "Critical" : "Warning"}</Badge></span>
                <span className="min-w-0 flex-1 basis-64">
                  <Link href={`/clients/${a.clientId}`} className="font-semibold hover:underline">{a.clientName}</Link>
                  <span className="text-xs text-slate-500"> · {csmOf.get(a.clientId)}</span>
                  <span className="block text-xs text-slate-600"><span className="font-medium text-ink">{a.title}.</span> {a.detail}</span>
                </span>
                <span className="flex items-center gap-3">
                  <Link href={`/clients/${a.clientId}?tab=activity`} className="text-xs underline">Add a task</Link>
                  <AckButton alertKey={a.key} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Training Participation Watchlist" subtitle={`Accounts whose training participation, a health score input, fell 3 points or more against the previous ${unit}, worst first. Average Participation shows whether people still use the platform for other things.`} />
        {watch.length === 0 ? (
          <EmptyState title="Nothing on the watchlist">No account lost 3 points of training participation or more.</EmptyState>
        ) : (
          <DataTable searchable={false} canExport={can(user.role, "export:csv")} exportName={`watchlist-${period}`}
            columns={[
              { key: "account", header: "Account" }, { key: "csm", header: "CSM" },
              { key: "participation", header: "Training Participation", align: "right" }, { key: "change", header: "Change", align: "right" }, { key: "averageParticipation", header: "Average Participation", align: "right", hint: "Logged in ÷ active users" },
              { key: "knowledge", header: "Knowledge", align: "right" }, { key: "streak", header: "Declining For", align: "right" }, { key: "action", header: "Suggested Action" },
            ]} rows={rows} />
        )}
        <p className="border-t hairline py-3 pl-5 pr-[max(1.25rem,calc(100%_-_120ch))] text-xs text-slate-500">
          <span className={cn("font-medium text-ink")}>Escalate</span> for Critical accounts, <span className="font-medium text-ink">Review</span> for At Risk accounts or two {unit}s of decline, <span className="font-medium text-ink">Monitor</span> otherwise.
          {" "}Accounts in the Critical or At Risk bands are marked <RiskBadge risk="critical" /> or <RiskBadge risk="at_risk" /> on their client page.
        </p>
      </Card>

      {insights.hasUsage && (
        <Card>
          <CardHeader title="Usage Drops" subtitle="Sharp falls against the previous period: average participation down 10 points or more, Max questions down 40% or more, or broadcast reach down 15 points or more" />
          {drops.length === 0 ? (
            <EmptyState title="No sharp drops">{openMonth ? "Feature, Max and broadcast use is counted by calendar month, so falls show once the month is over. Choose a finished month or a quarter under Period." : ctx.filters.inProgress ? "The period is less than half over, so falls are not flagged yet." : "No client's engagement, Max use or broadcast reach fell sharply."}</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {drops.map((d) => (
                <li key={`${d.clientId}:${d.what}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                  <span className="w-24 shrink-0"><Badge tone={d.severity === "critical" ? "critical" : "warn"}>{d.severity === "critical" ? "Critical" : "Warning"}</Badge></span>
                  <span className="min-w-0 flex-1 basis-64">
                    <Link href={`/insights/health?period=${monthly ? quarterOfMonth(period) : period}&focus=${d.clientId}`} className="font-semibold hover:underline">{d.name}</Link>
                    <span className="text-xs text-slate-500"> · {d.csm}</span>
                    <span className="block text-xs text-slate-600"><span className="font-medium text-ink">{d.what}.</span> {d.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
