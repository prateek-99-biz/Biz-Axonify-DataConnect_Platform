import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { SourceUnavailable, Card, CardHeader } from "@/components/ui/primitives";
import { KpiStrip, KpiTile, PageHeader, ScopeTag } from "@/components/dashboard/primitives";
import { MultiLine, SingleLine } from "@/components/dashboard/dash-charts";
import { QBR_PAGES } from "@/components/dashboard/pages";
import { House } from "lucide-react";
import { headline, monthAxisLabel, monthLabel, perLoggedIn } from "@/server/dashboard/calc";
import { carryQuery, loadQbr } from "@/server/dashboard/context";
import type { SearchParams } from "@/server/services/context";
import { fmtCompact, fmtPct } from "@/lib/utils";

/** Frequency is an average over logged-in users; with nobody logged in there is none, so it reads "—", not "0.0 days". */
const fmtDays = (n: number | null) => (n == null ? "—" : `${n.toFixed(1)} days`);

export default async function QbrHome({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = await loadQbr(sp);
  if (!q.ok) return <SourceUnavailable reason={q.reason} />;
  const { data, range } = q.ctx;
  const h = headline(data, range);
  const qs = carryQuery(sp);

  const series = h.months.map((m) => ({
    month: monthAxisLabel(m.month, data.asOf), frequency: perLoggedIn(m, m.frequency), participation: m.activeUsers ? m.trainingUsers / m.activeUsers : null,
    averageParticipation: m.activeUsers ? m.loggedInUsers / m.activeUsers : null,
  }));

  return (
    <div className="space-y-6">
      <PageHeader icon={House} title="Axonify Data Connect" subtitle={`${data.clientName} \u00b7 ${monthLabel(range.from)} to ${monthLabel(range.to)}`} />

      <KpiStrip cols={6}>
        <KpiTile label="Engagement Health" metric="health" scope="month" scopeLabel="Month + snapshot" value={fmtPct(h.health, 0)} hint="50% training participation + 50% knowledge" />
        <KpiTile label="Average Frequency" metric="frequency" scope="month" value={fmtDays(h.latest ? perLoggedIn(h.latest, h.latest.frequency) : null)} hint="Days active per logged-in user" />
        <KpiTile label="Active Users" metric="activeUsers" scope="month" value={fmtCompact(h.latest?.activeUsers)} hint="Latest month in range" />
        <KpiTile label="Training Participation" metric="participation" scope="month" value={fmtPct(h.participation, 0)} hint="Training users ÷ active users" />
        <KpiTile label="Average Participation" metric="averageParticipation" scope="month" value={fmtPct(h.averageParticipation, 0)} hint="Logged-in users ÷ active users" />
        <KpiTile label="Average Knowledge" metric="currentKnowledge" scope="snapshot" value={fmtPct(h.avgKnowledge, 0)} hint="Average current score across all topic levels (as in Axonify reports)" />
      </KpiStrip>

      <Card>
        <CardHeader title="Dashboard Pages" subtitle="Jump into any area of the report" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          {QBR_PAGES.slice(1).map((p) => (
            <Link key={p.href} href={`${p.href}${qs}`} className="group flex items-center gap-3 rounded-2xl border border-line/70 bg-white/40 p-3 transition-all hover:-translate-y-0.5 hover:border-brand/60 hover:shadow-glass dark:bg-white/5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/15 text-brand-ink transition-colors group-hover:bg-gradient-to-br group-hover:from-brand group-hover:to-brand-accent group-hover:text-navy">
                <p.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{p.label}</span>
                <span className="block truncate text-xs text-slate-500">{p.blurb}</span>
              </span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-brand-ink" aria-hidden />
            </Link>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Average Frequency by Month" badge={<ScopeTag scope="range" />} subtitle="Days active per logged-in user" />
          <div className="p-4"><SingleLine data={series} xKey="month" yKey="frequency" label="Average Frequency" format="decimal" accent="orange" /></div>
        </Card>
        <Card>
          <CardHeader title="Training and Average Participation by Month" badge={<ScopeTag scope="range" />} subtitle="Training users and logged-in users ÷ active users" />
          <div className="p-4"><MultiLine data={series} xKey="month" series={[{ key: "participation", label: "Training Participation", accent: "green" }, { key: "averageParticipation", label: "Average Participation", accent: "orange" }]} /></div>
        </Card>
      </div>
    </div>
  );
}
