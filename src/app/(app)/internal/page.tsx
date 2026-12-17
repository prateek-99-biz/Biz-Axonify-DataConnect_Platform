import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requirePagePermission } from "@/server/auth/guard";
import { can } from "@/server/auth/rbac";
import type { SearchParams } from "@/server/services/context";
import { loadInsights } from "@/server/services/insights-context";
import { LEADER_METRICS, rankBy, valueStatus } from "@/server/services/insights";
import { buildPortfolio, deriveAlerts } from "@/server/services/portfolio";
import { ackedAlertKeys } from "@/server/services/alert-acks";
import { bookSummary, buildAccountCards, buildRenewals, buildWatchlist, csmKey, csmKeyForEmail, NO_SIGNAL, renewalValueByCurrency } from "@/server/services/accounts";
import { salesforceOnlyClients, sampleCount } from "@/server/services/salesforce-accounts";
import { periodKey, periodLabel } from "@/server/metrics/period";
import { Badge, Card, SourceUnavailable } from "@/components/ui/primitives";
import { PeriodNotice } from "@/components/internal/period-notice";
import { SampleNotice } from "@/components/internal/sample-notice";
import { cn, fmtNumber, fmtHealth, fmtPct } from "@/lib/utils";

interface Tile { name: string; href: string | null; value: string; note: string; status?: string }

function TileView({ t }: { t: Tile }) {
  const body = (
    <Card className={cn("h-full p-5 transition-all duration-300", t.href ? "border-t-4 border-t-biz-purple group-hover:-translate-y-0.5 group-hover:shadow-lift" : "border-dashed")}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold">{t.name}</p>
        {t.status ? <Badge>{t.status}</Badge> : <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden />}
      </div>
      <p className={cn("mt-3 text-3xl font-semibold tabular-nums tracking-tight", !t.href && "text-slate-400")}>{t.value}</p>
      <p className="mt-1 text-xs text-slate-600">{t.note}</p>
    </Card>
  );
  return t.href ? <Link href={t.href} className="group block">{body}</Link> : <div className="group">{body}</div>;
}

export default async function InternalHomePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("dashboard:internal");
  const loaded = await loadInsights(await searchParams);
  if (!loaded.ok) return <SourceUnavailable reason={loaded.reason} />;
  const { ctx, insights } = loaded;
  const period = periodKey(ctx.filters.period);
  const today = new Date().toISOString().slice(0, 10);
  const [sample, sfOnly] = await Promise.all([sampleCount(), salesforceOnlyClients()]);
  // Salesforce-only accounts count for renewals and CSM books, never for health, alerts or rankings.
  const accounts = [...ctx.clients, ...sfOnly];

  const view = buildPortfolio(ctx.clients, ctx.rows, { ...ctx.filters, client: null, industry: null });
  const acked = new Set(await ackedAlertKeys(user.id));
  const openAlerts = deriveAlerts(view, ctx.filters.period).filter((a) => !acked.has(a.key));
  const watch = buildWatchlist(view.clients, ctx.rows, ctx.filters.period, ctx.filters.inProgress);
  const renewals = buildRenewals(accounts, view.clients, today, 90);
  const renewTotals = renewalValueByCurrency(renewals);

  const aiBoard = LEADER_METRICS.find((m) => m.key === "maxPer100");
  const aiLeader = aiBoard ? rankBy(insights.clients, aiBoard)[0] : undefined;
  const atRiskValue = insights.clients.filter((c) => c.client.commercial?.licenseValue != null && valueStatus(c.licenceUse, c.risk) !== "Good Value" && valueStatus(c.licenceUse, c.risk) !== "Unknown").length;

  const mine = csmKeyForEmail(user.email, accounts);
  const books = new Set(accounts.map(csmKey).filter((k) => k !== ""));
  let accountsTile: Tile;
  if (mine) {
    const s = bookSummary(buildAccountCards(accounts.filter((c) => csmKey(c) === mine), ctx.rows, ctx.filters.period, new Map([["", NO_SIGNAL]]), today, ctx.filters.inProgress));
    accountsTile = { name: "My Accounts", href: "/csm", value: String(s.accounts), note: `${s.needAttention} need attention · ${s.renewing90} renewing in 90 days` };
  } else {
    accountsTile = { name: "My Accounts", href: "/csm", value: String(books.size), note: books.size === 0 ? "No CSM data loaded yet" : `CSM book${books.size === 1 ? "" : "s"}; pick one to view` };
  }

  const tiles: Tile[] = [
    accountsTile,
    { name: "Alerts and Watchlist", href: "/alerts", value: String(openAlerts.length), note: `${openAlerts.filter((a) => a.severity === "critical").length} critical · ${watch.length} on the watchlist` },
    { name: "Renewals", href: "/renewals", value: String(renewals.length), note: renewTotals.length ? `in 90 days · ${renewTotals.map((t) => `${t.currency} ${fmtNumber(Math.round(t.total))}`).join(" · ")}` : "in 90 days" },
    { name: "Account Health", href: "/insights/health", value: fmtHealth(view.kpis.current.healthScore), note: `all clients' users together · ${view.riskCounts.critical + view.riskCounts.at_risk} Critical or At Risk` },
    { name: "Client Leaderboard", href: "/insights/leaderboard", value: aiLeader ? aiLeader.insight.client.name : String(insights.clients.length), note: aiLeader ? "uses Max the most · see who leads on every measure" : "clients ranked on training and average participation, and growth" },
    { name: "Max AI Usage", href: "/insights/ai", value: insights.hasUsage ? fmtNumber(insights.total.usage.maxQueries) : "—", note: insights.hasUsage ? `questions asked · ${fmtPct(insights.total.usage.maxAdoption)} of active users ask Max` : "waiting for the monthly usage refresh" },
    { name: "Benchmarks and Features", href: "/insights/benchmarks", value: insights.hasUsage ? fmtPct(insights.total.usage.engagement) : "—", note: "average participation across all clients · compare one client with its peers" },
    { name: "Cost to Serve", href: "/insights/cost", value: String(atRiskValue), note: "accounts with contract value At Risk or Under-Used" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Internal Home<Badge tone="biz" className="ml-3 align-middle">Internal Only</Badge></h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          The pages only the Biz team sees, with one live number from each, for {periodLabel(ctx.filters.period)}. Nothing here is shown to clients.
          {" "}Your role is {can(user.role, "settings:manage") ? "Admin" : "Member"}.
        </p>
      </div>
      <PeriodNotice label={periodLabel(ctx.filters.period)} progress={ctx.progress} asOf={ctx.asOf} />
      <SampleNotice count={sample} canRemove={can(user.role, "settings:manage")} />
      <section aria-label="Internal pages" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((t) => <TileView key={t.name} t={t} />)}
      </section>
      <p className="text-xs text-slate-500">Period {period}. See <Link href="/how-it-works" className="underline">How It Works</Link>.</p>
    </div>
  );
}
