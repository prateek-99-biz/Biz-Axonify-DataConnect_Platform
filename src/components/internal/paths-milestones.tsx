import type { ClientMilestoneRow, ClientPathRow, Result } from "@/server/data/ports";
import { asOfDay } from "@/server/metrics/period";
import { milestonesByMonth, milestonesByName, milestoneTotals, pathTotals } from "@/server/services/paths";
import { Badge, Card, CardHeader, EmptyState, SourceUnavailable } from "@/components/ui/primitives";
import { KpiStrip } from "@/components/ui/kpi";
import { CompareBars } from "@/components/charts/charts";
import { DataTable, type TableRow } from "@/components/tables/data-table";
import { fmtNumber, fmtPct } from "@/lib/utils";

const days = (v: number | null) => (v == null ? "—" : `${Math.round(v)} days`);

/** The 12 months ending at `last` (YYYY-MM), oldest first. */
export function twelveMonthsTo(last: string): string[] {
  const end = Number(last.slice(0, 4)) * 12 + Number(last.slice(5, 7)) - 1;
  return Array.from({ length: 12 }, (_, i) => {
    const idx = end - 11 + i;
    return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
  });
}

/**
 * Client 360's Paths & Milestones tab: AdminZone's Assigned Paths report (a snapshot of the latest refresh) and its
 * Milestones report (milestones due in the chosen period, and the 12 months to its end).
 */
export function PathsMilestones({ paths, milestones, months, chartTo, label, asOf, exportName, canExport }: {
  paths: Result<ClientPathRow[]>; milestones: Result<ClientMilestoneRow[]>;
  /** Months of the chosen period (2026-12, or 2026-10 to 2026-12, ...). */
  months: string[]; chartTo: string; label: string; asOf: string; exportName: string; canExport: boolean;
}) {
  return (
    <div className="space-y-6">
      {paths.status !== "ok" ? <SourceUnavailable reason={paths.reason} /> : <PathsCard rows={paths.data} asOf={asOf} exportName={exportName} canExport={canExport} />}
      {milestones.status !== "ok" ? <SourceUnavailable reason={milestones.reason} />
        : <MilestonesCard rows={milestones.data} months={months} chartTo={chartTo} label={label} exportName={exportName} canExport={canExport} />}
    </div>
  );
}

function PathsCard({ rows, asOf, exportName, canExport }: { rows: ClientPathRow[]; asOf: string; exportName: string; canExport: boolean }) {
  const subtitle = `People assigned in the last 12 months, as of the ${asOfDay(asOf)} refresh, as AdminZone's Assigned Paths report shows them`;
  if (rows.length === 0) return <Card><CardHeader title="Assigned Paths" subtitle={subtitle} /><EmptyState title="No assigned paths">No one was assigned a path in the last 12 months.</EmptyState></Card>;
  const t = pathTotals(rows);
  const tr: TableRow[] = [...rows].sort((a, b) => b.assignedUsers - a.assignedUsers || a.programName.localeCompare(b.programName)).map((r) => ({
    id: r.programId,
    cells: {
      path: { v: r.programName },
      status: { v: r.programStatus, node: r.programStatus ? <Badge tone={r.programStatus.toLowerCase() === "released" ? "good" : "neutral"}>{r.programStatus}</Badge> : "—" },
      progress: { v: r.avgProgress, node: fmtPct(r.avgProgress) },
      assigned: { v: r.assignedUsers, node: fmtNumber(r.assignedUsers) },
      notStarted: { v: r.notStarted, node: fmtNumber(r.notStarted) },
      inProgress: { v: r.inProgress, node: fmtNumber(r.inProgress) },
      completed: { v: r.completed, node: fmtNumber(r.completed) },
      rate: { v: r.assignedUsers ? r.completed / r.assignedUsers : null, node: fmtPct(r.assignedUsers ? r.completed / r.assignedUsers : null) },
      days: { v: r.avgDaysToComplete, node: days(r.avgDaysToComplete) },
      start: { v: r.startDate }, end: { v: r.endDate },
    },
  }));
  return (
    <Card>
      <CardHeader title="Assigned Paths" subtitle={subtitle} />
      <div className="px-4 pt-4">
        <KpiStrip items={[
          { label: "Paths", value: fmtNumber(t.paths) },
          { label: "People Assigned", value: fmtNumber(t.assigned) },
          { label: "Completed", accent: "green", value: fmtPct(t.completionRate), note: `${fmtNumber(t.completed)} people` },
          { label: "In Progress", value: fmtNumber(t.inProgress) },
          { label: "Not Started", accent: "orange", value: fmtNumber(t.notStarted) },
          { label: "Average Progress", value: fmtPct(t.avgProgress) },
        ]} />
      </div>
      <DataTable searchable={rows.length > 8} canExport={canExport} exportName={`${exportName}-paths`}
        columns={[
          { key: "path", header: "Path" }, { key: "status", header: "Status" }, { key: "progress", header: "Average Progress", align: "right" },
          { key: "assigned", header: "Assigned", align: "right" }, { key: "notStarted", header: "Not Started", align: "right" }, { key: "inProgress", header: "In Progress", align: "right" },
          { key: "completed", header: "Completed", align: "right" }, { key: "rate", header: "Completion", align: "right", hint: "Completed ÷ assigned" },
          { key: "days", header: "Days to Complete", align: "right", hint: "Average days from first login to the path to first completing it" },
          { key: "start", header: "Start" }, { key: "end", header: "End" },
        ]} rows={tr} />
      <p className="border-t hairline px-4 py-3 text-xs text-slate-500">A person on two paths counts on each. People who were unassigned, or assigned more than 12 months ago, are left out, as in AdminZone.</p>
    </Card>
  );
}

function MilestonesCard({ rows, months, chartTo, label, exportName, canExport }: { rows: ClientMilestoneRow[]; months: string[]; chartTo: string; label: string; exportName: string; canExport: boolean }) {
  const title = `Milestones Due in ${label}`;
  const subtitle = "Active users' milestones by due date, as AdminZone's Milestones report counts them. Not completed means past due and still open.";
  if (rows.length === 0) return <Card><CardHeader title="Milestones" subtitle={subtitle} /><EmptyState title="No milestones">This client has no active milestones due in the last two years.</EmptyState></Card>;
  const t = milestoneTotals(rows, months);
  const byName = milestonesByName(rows, months);
  const chart = milestonesByMonth(rows, twelveMonthsTo(chartTo)).map((m) => ({ month: m.month, onTime: m.onTime, late: m.late, notCompleted: m.notCompleted }));
  const tr: TableRow[] = byName.map((m) => ({
    id: m.milestoneId,
    cells: {
      milestone: { v: m.milestone }, program: { v: m.program }, allowed: { v: m.daysAllowed, node: days(m.daysAllowed) },
      due: { v: m.due, node: fmtNumber(m.due) }, onTime: { v: m.onTime, node: fmtNumber(m.onTime) }, late: { v: m.late, node: fmtNumber(m.late) },
      notCompleted: { v: m.notCompleted, node: fmtNumber(m.notCompleted) }, rate: { v: m.onTimeRate, node: fmtPct(m.onTimeRate) },
      onTimeDays: { v: m.avgDaysOnTime, node: days(m.avgDaysOnTime) }, lateDays: { v: m.avgDaysLate, node: days(m.avgDaysLate) },
    },
  }));
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      {t.due === 0 ? <EmptyState title={`No milestones were due in ${label}`}>The chart shows the months before.</EmptyState> : (
        <div className="px-4 pt-4">
          <KpiStrip items={[
            { label: "Completed on Time", accent: "green", value: fmtPct(t.onTimeRate), note: `${fmtNumber(t.onTime)} of ${fmtNumber(t.due)}` },
            { label: "Completed Late", accent: "orange", value: fmtNumber(t.late) },
            { label: "Not Completed", value: fmtNumber(t.notCompleted) },
            { label: "On Time (Average)", value: days(t.avgDaysOnTime) },
            { label: "Late (Average)", value: days(t.avgDaysLate) },
          ]} />
        </div>
      )}
      <div className="p-4">
        <p className="mb-2 text-xs font-medium text-slate-500">By month due, the 12 months to {chartTo}</p>
        <CompareBars format="number" xKey="month" data={chart} series={[{ key: "onTime", label: "On Time" }, { key: "late", label: "Late" }, { key: "notCompleted", label: "Not Completed" }]} />
      </div>
      {tr.length > 0 && (
        <DataTable searchable={tr.length > 8} canExport={canExport} exportName={`${exportName}-milestones`}
          columns={[
            { key: "milestone", header: "Milestone" }, { key: "program", header: "Path" }, { key: "allowed", header: "Days Allowed", align: "right" },
            { key: "due", header: "Due", align: "right" }, { key: "onTime", header: "On Time", align: "right" }, { key: "late", header: "Late", align: "right" },
            { key: "notCompleted", header: "Not Completed", align: "right" }, { key: "rate", header: "% on Time", align: "right" },
            { key: "onTimeDays", header: "On Time (Avg)", align: "right" }, { key: "lateDays", header: "Late (Avg)", align: "right" },
          ]} rows={tr} />
      )}
    </Card>
  );
}
