import type { RiskLevel } from "@/server/metrics/calculations";
import { estimateTextWidth, type Measure } from "@/lib/text-width";

export interface TimelineItem { id: string; name: string; days: number; risk: RiskLevel }

/** One dot on the timeline: accounts renewing within a few days of each other share it, so their labels cannot pile up. */
export interface TimelineCluster {
  key: string;
  x: number;
  items: TimelineItem[];
  /** The worst health among the accounts, which colours the dot. */
  risk: RiskLevel;
  label: string;
  /** Where the label is centred: under the dot, pulled in from the edges so it is never cut off. */
  labelX: number;
  /** Which label row: 0 to 4 (see LANES), or null when no row has room; the dot's tooltip still names everyone. */
  lane: number | null;
}

export const GEOMETRY = { W: 680, LEFT: 24, RIGHT: 24, AXIS: 66, HEIGHT: 130, SPAN_DAYS: 365 } as const;
/** Label rows, nearest the axis first, alternating above and below. Values are y positions. */
export const LANES = [GEOMETRY.AXIS - 16, GEOMETRY.AXIS + 38, GEOMETRY.AXIS - 32, GEOMETRY.AXIS + 54, GEOMETRY.AXIS - 48] as const;

const SEVERITY: Record<RiskLevel, number> = { critical: 4, at_risk: 3, moderate: 2, healthy: 1, unknown: 0 };
const MERGE_PX = 8;
const GAP_PX = 10;
const MAX_CHARS = 18;
export const FONT_SIZE = 11;
export const TODAY_LABEL = "Today";

export type { Measure } from "@/lib/text-width";

/** A cautious width for an 11-unit label before the browser has measured it (see estimateTextWidth). */
export const estimateWidth: Measure = (label) => estimateTextWidth(label, FONT_SIZE);

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function timelineX(days: number): number {
  const { LEFT, W, RIGHT, SPAN_DAYS } = GEOMETRY;
  return LEFT + (days / SPAN_DAYS) * (W - LEFT - RIGHT);
}

/**
 * Turns renewals into dots and labels that never overlap: nearby renewals become one dot ("boehringer +3"), and each
 * label goes in the first row where it fits. The "Today" mark holds the start of the first row below the axis.
 */
export function layoutTimeline(items: TimelineItem[], measure: Measure = estimateWidth): TimelineCluster[] {
  const { W, SPAN_DAYS } = GEOMETRY;
  const inside = items.filter((i) => i.days >= 0 && i.days <= SPAN_DAYS).sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));

  const groups: TimelineItem[][] = [];
  for (const it of inside) {
    const last = groups.at(-1);
    if (last && timelineX(it.days) - timelineX(last[0].days) <= MERGE_PX) last.push(it);
    else groups.push([it]);
  }

  // Where each row's last label ends. "Today" sits on the first row below the axis, just right of the start.
  const ends: number[] = LANES.map(() => -Infinity);
  ends[1] = timelineX(0) + 6 + measure(TODAY_LABEL);

  return groups.map((g) => {
    const x = timelineX(g[0].days);
    const label = g.length === 1 ? short(g[0].name, MAX_CHARS) : `${short(g[0].name, MAX_CHARS - 4)} +${g.length - 1}`;
    const half = measure(label) / 2;
    const labelX = Math.min(Math.max(x, half), W - half);
    const from = labelX - half, to = labelX + half;
    const lane = ends.findIndex((end) => from >= end + GAP_PX);
    if (lane >= 0) ends[lane] = to;
    const risk = g.reduce<RiskLevel>((worst, it) => (SEVERITY[it.risk] > SEVERITY[worst] ? it.risk : worst), g[0].risk);
    return { key: g.map((it) => it.id).join("|"), x, items: g, risk, label, labelX, lane: lane >= 0 ? lane : null };
  });
}
