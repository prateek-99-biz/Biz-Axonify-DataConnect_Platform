"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { PALETTE, useChartTheme } from "@/components/charts/charts";
import { useIsDark } from "@/components/shell/theme-toggle";
import { PROGRESS_LABEL, PROGRESS_ORDER } from "@/server/dashboard/calc";
import type { ProgressStatus } from "@/server/dashboard/types";

/**
 * A legend above the plot gets room underneath: the top axis label sits centred on the plot's top edge, so without the
 * gap half of it rises into the legend's last line (seen on the matrix on a phone, where the legend wraps).
 */
const TOP_LEGEND = { fontSize: 12, paddingBottom: 10 } as const;

type Row = Record<string, number | string | null>;
type Fmt = "pct" | "pct1" | "number" | "decimal";

const fmt = (kind: Fmt) => (v: number) =>
  kind === "pct" ? `${(v * 100).toFixed(0)}%` : kind === "pct1" ? `${(v * 100).toFixed(1)}%` : kind === "decimal" ? v.toFixed(1) : new Intl.NumberFormat("en-US", { notation: v >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(v);

/** One progress palette everywhere (the source report used two different mappings). Greens = success, slate recedes. */
const PROGRESS_COLORS = {
  light: { notStarted: "#CBD5E1", beginner: "#5B8DEF", intermediate: "#F59E0B", graduate: "#79C753", expert: "#0B7A4B" },
  dark: { notStarted: "#475569", beginner: "#8CB8FF", intermediate: "#FBBF24", graduate: "#8BD866", expert: "#2DD48C" },
} as const;

export function useProgressColors() {
  return PROGRESS_COLORS[useIsDark() ? "dark" : "light"];
}

/** Percentage axes get a 5-point pad (clamped to 0-100%) so tiny month-to-month movement is not blown up. */
const axisDomain = (kind: Fmt): [number | "auto" | ((v: number) => number), number | "auto" | ((v: number) => number)] =>
  kind === "pct" || kind === "pct1" ? [(min: number) => Math.max(0, Math.floor((min - 0.05) * 20) / 20), (max: number) => { const c = Math.min(1, Math.ceil((max + 0.05) * 20) / 20); return c >= 0.75 ? Math.min(1, Math.ceil(c * 4) / 4) : c; }] : ["auto", "auto"];

const Frame = ({ height, label, children }: { height: number; label: string; children: React.ReactElement }) => (
  <div style={{ height }} role="img" aria-label={label}>
    <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
  </div>
);

/** Position of each accent in the chart palette: green, purple, orange. */
const ACCENT_INDEX = { green: 0, purple: 1, orange: 2 } as const;

export function SingleLine({ data, xKey, yKey, label, format = "pct", height = 240, domain, accent }: {
  data: Row[]; xKey: string; yKey: string; label: string; format?: Fmt; height?: number; domain?: [number | "auto", number | "auto"]; accent?: keyof typeof ACCENT_INDEX;
}) {
  const t = useChartTheme();
  const f = fmt(format);
  return (
    <Frame height={height} label={`${label} by month`}>
      <LineChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={t.grid} vertical={false} />
        <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} dy={6} minTickGap={18} />
        <YAxis tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} tickFormatter={f} width={44} domain={domain ?? axisDomain(format)} />
        <Tooltip formatter={(v) => f(Number(v))} contentStyle={t.tooltip} labelStyle={{ color: t.tooltip.color, fontWeight: 600 }} itemStyle={{ color: t.tooltip.color }} />
        <Line isAnimationActive={false} type="monotone" dataKey={yKey} name={label} stroke={t.color({ key: yKey, label }, accent ? ACCENT_INDEX[accent] : 4)} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} />
      </LineChart>
    </Frame>
  );
}

/** Several series on one axis, such as training participation beside Average Participation, with a legend. */
export function MultiLine({ data, xKey, series, format = "pct", height = 260 }: {
  data: Row[]; xKey: string; series: { key: string; label: string; accent: keyof typeof ACCENT_INDEX }[]; format?: Fmt; height?: number;
}) {
  const t = useChartTheme();
  const f = fmt(format);
  return (
    <Frame height={height} label={`${series.map((s) => s.label).join(" and ")} by month`}>
      <LineChart data={data} margin={{ top: 12, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={t.grid} vertical={false} />
        <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} dy={6} minTickGap={18} />
        <YAxis tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} tickFormatter={f} width={44} domain={axisDomain(format)} />
        <Tooltip formatter={(v) => f(Number(v))} contentStyle={t.tooltip} labelStyle={{ color: t.tooltip.color, fontWeight: 600 }} itemStyle={{ color: t.tooltip.color }} />
        <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: t.tick }}>{v}</span>} />
        {series.map((s) => (
          <Line key={s.key} isAnimationActive={false} type="monotone" dataKey={s.key} name={s.label} stroke={t.color({ key: s.key, label: s.label }, ACCENT_INDEX[s.accent])} strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls={false} />
        ))}
      </LineChart>
    </Frame>
  );
}

export function DualAxisLine({ data, xKey, left, right, height = 300 }: {
  data: Row[]; xKey: string; left: { key: string; label: string; format: Fmt }; right: { key: string; label: string; format: Fmt }; height?: number;
}) {
  const t = useChartTheme();
  const fl = fmt(left.format), fr = fmt(right.format);
  const c1 = t.color({ key: "a", label: "" }, 0), c2 = t.color({ key: "b", label: "" }, 2);
  return (
    <Frame height={height} label={`${left.label} and ${right.label} by month`}>
      <LineChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={t.grid} vertical={false} />
        <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} dy={6} minTickGap={18} />
        <YAxis yAxisId="l" tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} tickFormatter={fl} width={44} domain={axisDomain(left.format)} />
        <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} tickFormatter={fr} width={40} domain={axisDomain(right.format)} />
        <Tooltip formatter={(v, name) => (name === left.label ? fl(Number(v)) : fr(Number(v)))} contentStyle={t.tooltip} labelStyle={{ color: t.tooltip.color, fontWeight: 600 }} itemStyle={{ color: t.tooltip.color }} />
        <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: t.tick }}>{v}</span>} />
        <Line isAnimationActive={false} yAxisId="l" type="monotone" dataKey={left.key} name={left.label} stroke={c1} strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
        <Line isAnimationActive={false} yAxisId="r" type="monotone" dataKey={right.key} name={right.label} stroke={c2} strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
      </LineChart>
    </Frame>
  );
}

/** Horizontal bars; one or two series per category (e.g. current vs baseline knowledge). */
export function HBars({ data, nameKey, series, format = "pct", rowHeight = 30, maxHeight = 460, nameWidth = 200 }: {
  data: Row[]; nameKey: string; series: { key: string; label: string; color?: number }[]; format?: Fmt; rowHeight?: number; maxHeight?: number; nameWidth?: number;
}) {
  const t = useChartTheme();
  const f = fmt(format);
  const h = Math.max(160, data.length * rowHeight * series.length + 50);
  const trunc = (s: string) => (s.length > 34 ? `${s.slice(0, 33)}…` : s);
  return (
    <div className="overflow-y-auto" style={{ maxHeight }}>
      <Frame height={h} label={`${series.map((s) => s.label).join(" and ")} by ${nameKey}`}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }} barGap={2}>
          <CartesianGrid stroke={t.grid} horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} tickFormatter={f} domain={format === "pct" ? [0, 1] : [0, "auto"]} />
          <YAxis type="category" dataKey={nameKey} width={nameWidth} tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} tickFormatter={trunc} interval={0} />
          <Tooltip formatter={(v) => f(Number(v))} contentStyle={t.tooltip} labelStyle={{ color: t.tooltip.color, fontWeight: 600 }} itemStyle={{ color: t.tooltip.color }} cursor={{ fill: t.cursor }} />
          {series.length > 1 && <Legend itemSorter={null} wrapperStyle={TOP_LEGEND} iconType="circle" iconSize={8} verticalAlign="top" formatter={(v) => <span style={{ color: t.tick }}>{v}</span>} />}
          {series.map((s, i) => <Bar isAnimationActive={false} key={s.key} dataKey={s.key} name={s.label} fill={t.color({ key: s.key, label: s.label }, s.color ?? i * 2)} radius={[0, 5, 5, 0]} maxBarSize={14} />)}
        </BarChart>
      </Frame>
    </div>
  );
}

/** Stacked progress bars (counts), horizontal. `percent` normalises each row to 100%. */
export function ProgressStack({ data, labelKey = "label", height, percent = false, showLegend = true }: {
  data: Row[]; labelKey?: string; height?: number; percent?: boolean; showLegend?: boolean;
}) {
  const t = useChartTheme();
  const colors = useProgressColors();
  const f = percent ? fmt("pct") : fmt("number");
  const h = height ?? Math.max(120, data.length * 56 + 60);
  return (
    <Frame height={h} label="Learner progress by status">
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }} stackOffset={percent ? "expand" : "none"}>
        <CartesianGrid stroke={t.grid} horizontal={false} />
        <XAxis type="number" tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} tickFormatter={f} />
        <YAxis type="category" dataKey={labelKey} width={96} tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} />
        <Tooltip formatter={(v) => new Intl.NumberFormat("en-US").format(Number(v))} contentStyle={t.tooltip} labelStyle={{ color: t.tooltip.color, fontWeight: 600 }} itemStyle={{ color: t.tooltip.color }} cursor={{ fill: t.cursor }} />
        {showLegend && <Legend itemSorter={null} wrapperStyle={TOP_LEGEND} iconType="circle" iconSize={8} verticalAlign="top" formatter={(v) => <span style={{ color: t.tick }}>{v}</span>} />}
        {PROGRESS_ORDER.map((k: ProgressStatus) => <Bar isAnimationActive={false} key={k} dataKey={k} name={PROGRESS_LABEL[k]} stackId="p" fill={colors[k]} maxBarSize={30} />)}
      </BarChart>
    </Frame>
  );
}

/**
 * A slice's share beside the ring, held inside the chart: on a phone the ring nearly fills the width, and a label
 * placed at the usual spot to its left or right ran off the edge ("00.0%" for a single 100% slice).
 */
function PieShareLabel(p: { x?: number; y?: number; cx?: number; percent?: number; textAnchor?: string; fill?: string }) {
  const share = p.percent ?? 0;
  if (share < 0.04) return null;
  const text = `${(share * 100).toFixed(1)}%`;
  const w = text.length * 7 + 4;
  const right = 2 * (p.cx ?? 0);
  const anchor = p.textAnchor === "end" ? "end" : p.textAnchor === "start" ? "start" : "middle";
  const x = anchor === "end" ? Math.max(p.x ?? 0, w) : anchor === "start" ? Math.min(p.x ?? 0, right - w) : (p.x ?? 0);
  return <text x={x} y={p.y} textAnchor={anchor} dominantBaseline="central" fill={p.fill} fontSize={12}>{text}</text>;
}

export function Donut({ data, height = 260 }: { data: { name: string; value: number }[]; height?: number }) {
  const t = useChartTheme();
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const palette = [t.color({ key: "a", label: "" }, 0), t.color({ key: "b", label: "" }, 4), t.color({ key: "c", label: "" }, 3)];
  return (
    <Frame height={height} label="Share by platform">
      <PieChart>
        <Tooltip formatter={(v, n) => [`${new Intl.NumberFormat("en-US").format(Number(v))} (${((Number(v) / total) * 100).toFixed(1)}%)`, n]} contentStyle={t.tooltip} itemStyle={{ color: t.tooltip.color }} />
        <Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} formatter={(v) => <span style={{ color: t.tick }}>{v}</span>} />
        <Pie isAnimationActive={false} data={data} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="76%" paddingAngle={2} stroke="none"
          label={PieShareLabel} labelLine={false}>
          {data.map((d, i) => <Cell key={d.name} fill={palette[i % palette.length]} />)}
        </Pie>
      </PieChart>
    </Frame>
  );
}

export function HourColumns({ data, height = 260 }: { data: { hour: number; count: number }[]; height?: number }) {
  const t = useChartTheme();
  return (
    <Frame height={height} label="Training activity by hour of day">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={t.grid} vertical={false} />
        <XAxis dataKey="hour" tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} dy={6} interval={1} />
        <YAxis tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} width={44} tickFormatter={fmt("number")} />
        <Tooltip labelFormatter={(h) => `${String(h).padStart(2, "0")}:00`} formatter={(v) => new Intl.NumberFormat("en-US").format(Number(v))} contentStyle={t.tooltip} labelStyle={{ color: t.tooltip.color, fontWeight: 600 }} itemStyle={{ color: t.tooltip.color }} cursor={{ fill: t.cursor }} />
        <Bar isAnimationActive={false} dataKey="count" name="Training activities" fill={t.color({ key: "a", label: "" }, 0)} radius={[4, 4, 0, 0]} />
      </BarChart>
    </Frame>
  );
}

const SHAPES = ["diamond", "square", "circle", "triangle", "star"] as const;

export function QuadrantBubbles({ points, height = 480 }: {
  points: { segment: string; avgKnowledge: number; avgConfidence: number; learners: number }[]; height?: number;
}) {
  const t = useChartTheme();
  const dark = useIsDark();
  const colors = PALETTE[dark ? "dark" : "light"];
  const mid = dark ? "rgba(255,255,255,0.35)" : "rgba(29,43,67,0.4)";
  return (
    <Frame height={height} label="Learner segments by knowledge and confidence">
      <ScatterChart margin={{ top: 16, right: 24, bottom: 24, left: 8 }}>
        <CartesianGrid stroke={t.grid} />
        <XAxis type="number" dataKey="avgKnowledge" name="Average Knowledge" domain={[0, 1]} tickFormatter={fmt("pct")} tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false}
          label={{ value: "Average Knowledge Score", position: "bottom", offset: 4, fill: t.tick, fontSize: 12 }} />
        <YAxis type="number" dataKey="avgConfidence" name="Average Confidence" domain={[0, 1]} tickFormatter={fmt("pct")} tick={{ fontSize: 11, fill: t.tick }} tickLine={false} axisLine={false} width={48}
          label={{ value: "Average Confidence Score", angle: -90, position: "insideLeft", fill: t.tick, fontSize: 12 }} />
        <ZAxis type="number" dataKey="learners" range={[220, 1500]} name="Learners" />
        <ReferenceLine x={0.5} stroke={mid} strokeDasharray="6 5" />
        <ReferenceLine y={0.5} stroke={mid} strokeDasharray="6 5" />
        <Tooltip cursor={{ strokeDasharray: "3 3", stroke: t.grid }} contentStyle={t.tooltip} itemStyle={{ color: t.tooltip.color }}
          formatter={(v, n) => (n === "Learners" ? new Intl.NumberFormat("en-US").format(Number(v)) : `${(Number(v) * 100).toFixed(0)}%`)} />
        <Legend itemSorter={null} wrapperStyle={TOP_LEGEND} iconType="circle" iconSize={8} verticalAlign="top" formatter={(v) => <span style={{ color: t.tick }}>{v}</span>} />
        {points.map((p, i) => (
          <Scatter isAnimationActive={false} key={p.segment} name={p.segment} data={[p]} fill={colors[i % colors.length]} shape={SHAPES[i % SHAPES.length]} fillOpacity={0.85} />
        ))}
      </ScatterChart>
    </Frame>
  );
}
