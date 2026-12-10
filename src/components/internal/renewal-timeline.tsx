"use client";

import { useMemo } from "react";
import { useTextMeasure } from "@/components/charts/use-text-measure";
import type { RiskLevel } from "@/server/metrics/calculations";
import { FONT_SIZE, GEOMETRY, LANES, layoutTimeline, TODAY_LABEL, timelineX as x, type TimelineItem } from "./timeline-layout";

export type { TimelineItem } from "./timeline-layout";

const FILL: Record<RiskLevel, string> = { critical: "fill-critical", at_risk: "fill-warn", moderate: "fill-slate-400", healthy: "fill-brand", unknown: "fill-slate-300" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Renewals over the next twelve months, each dot coloured by the account's health. Accounts renewing within a few days
 * of each other share a dot; labels go in the first free row, so none overlap. Anything further out is counted, not drawn.
 *
 * Label widths depend on the viewer's font (Segoe UI, SF, Inter…), so the first drawing uses a cautious estimate and the
 * browser then measures every label in the page's real font and lays the labels out again from those widths.
 */
export function RenewalTimeline({ items, today }: { items: TimelineItem[]; today: string }) {
  const { W, LEFT, RIGHT, AXIS, HEIGHT, SPAN_DAYS } = GEOMETRY;
  const measure = useTextMeasure(FONT_SIZE);
  const clusters = useMemo(() => layoutTimeline(items, measure), [items, measure]);
  const drawn = clusters.reduce((n, c) => n + c.items.length, 0);
  const later = items.filter((i) => i.days > SPAN_DAYS).length;
  const start = new Date(`${today}T00:00:00Z`);
  const ticks = Array.from({ length: 7 }, (_, k) => {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + k * 2, 1));
    return { label: MONTHS[d.getUTCMonth()], days: Math.round((d.getTime() - start.getTime()) / 86_400_000) };
  }).filter((t) => t.days >= 0 && t.days <= SPAN_DAYS);
  const hasUnknown = clusters.some((c) => c.items.some((it) => it.risk === "unknown"));

  return (
    <div>
      {/* Below about 560 px the labels would shrink past reading, so on a phone the chart keeps that width and scrolls sideways. */}
      <div className="-mx-1 overflow-x-auto px-1">
      <svg viewBox={`0 0 ${W} ${HEIGHT}`} className="h-auto w-full min-w-[560px]" role="img" aria-label={`${drawn} renewals in the next twelve months`}>
        <line x1={LEFT} x2={W - RIGHT} y1={AXIS} y2={AXIS} className="stroke-slate-300" strokeWidth="1" />
        {ticks.map((t) => (
          <g key={t.label + t.days}>
            <line x1={x(t.days)} x2={x(t.days)} y1={AXIS - 4} y2={AXIS + 4} className="stroke-slate-300" strokeWidth="1" />
            <text x={x(t.days)} y={AXIS + 20} textAnchor="middle" className="fill-slate-500" fontSize="11">{t.label}</text>
          </g>
        ))}
        <line x1={x(0)} x2={x(0)} y1={AXIS - 14} y2={AXIS + 14} className="stroke-brand" strokeWidth="2" />
        <text x={x(0) + 6} y={LANES[1]} className="fill-slate-500" fontSize={FONT_SIZE}>{TODAY_LABEL}</text>
        {clusters.map((c) => {
          const y = c.lane == null ? null : LANES[c.lane];
          return (
            <g key={c.key}>
              <title>{c.items.map((it) => it.name).join(", ")}</title>
              <circle cx={c.x} cy={AXIS} r={c.items.length > 1 ? 8 : 7} className={FILL[c.risk]} />
              {y != null && <text x={c.labelX} y={y} textAnchor="middle" className="fill-ink" fontSize={FONT_SIZE}>{c.label}</text>}
            </g>
          );
        })}
      </svg>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
        {([["healthy", "Healthy"], ["moderate", "Moderate"], ["at_risk", "At Risk"], ["critical", "Critical"], ...(hasUnknown ? [["unknown", "No Health Score"] as const] : [])] as const).map(([k, l]) => (
          <span key={k} className="flex items-center gap-1.5"><svg width="10" height="10" aria-hidden><circle cx="5" cy="5" r="5" className={FILL[k]} /></svg>{l}</span>
        ))}
        <span>A dot marked +N stands for accounts renewing within a few days of each other; hover for every name.</span>
        {later > 0 && <span>{later} more renew{later === 1 ? "s" : ""} after twelve months</span>}
      </p>
    </div>
  );
}
