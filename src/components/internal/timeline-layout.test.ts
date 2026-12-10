import { describe, expect, it } from "vitest";
import { estimateWidth, GEOMETRY, LANES, layoutTimeline, timelineX, TODAY_LABEL, type Measure, type TimelineItem } from "./timeline-layout";

const item = (id: string, days: number, risk: TimelineItem["risk"] = "healthy", name = `client ${id}`): TimelineItem => ({ id, name, days, risk });
const extent = (c: ReturnType<typeof layoutTimeline>[number], measure: Measure) => [c.labelX - measure(c.label) / 2, c.labelX + measure(c.label) / 2];

// Fonts differ by computer, so the layout must hold for narrow, average and very wide text alike.
const MEASURES: [string, Measure][] = [["estimate", estimateWidth], ["narrow", (s) => s.length * 4], ["wide", (s) => s.length * 10]];

describe("renewal timeline layout", () => {
  it("merges accounts renewing within a few days into one dot coloured by the worst health", () => {
    const out = layoutTimeline([item("a", 21, "healthy", "boehringer"), item("b", 21, "at_risk"), item("c", 22, "moderate"), item("d", 23), item("e", 200)]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ label: "boehringer +3", risk: "at_risk" });
    expect(out[0].items.map((i) => i.id)).toEqual(["a", "b", "c", "d"]);
  });

  for (const [name, measure] of MEASURES) {
    it(`never lets two labels in the same row overlap, or touch Today (${name} text)`, () => {
      const many = Array.from({ length: 16 }, (_, i) => item(String(i), 3 + i * 11, "healthy", i % 2 ? `MWMW WIDE ${i}` : `gm ${i}`));
      const out = layoutTimeline(many, measure);
      for (let lane = 0; lane < LANES.length; lane++) {
        const row = out.filter((c) => c.lane === lane).map((c) => extent(c, measure)).sort((a, b) => a[0] - b[0]);
        if (lane === 1) row.unshift([timelineX(0) + 6, timelineX(0) + 6 + measure(TODAY_LABEL)]);
        for (let i = 1; i < row.length; i++) expect(row[i][0]).toBeGreaterThan(row[i - 1][1]);
      }
    });
  }

  it("counts wide letters and capitals as wider than narrow ones", () => {
    expect(estimateWidth("WWW")).toBeGreaterThan(estimateWidth("iii") * 2);
    expect(estimateWidth("gm")).toBeGreaterThan(15.8); // what Segoe UI actually draws at 11
  });

  it("keeps labels inside the chart and leaves room for the Today mark", () => {
    const out = layoutTimeline([item("a", 0, "healthy", "a very long client name indeed"), item("b", 365, "healthy", "another long client name")]);
    for (const c of out) {
      const [from, to] = extent(c, estimateWidth);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeLessThanOrEqual(GEOMETRY.W);
    }
    expect(out[0].lane).not.toBe(1);
  });

  it("leaves out renewals that are past or more than a year away", () => {
    expect(layoutTimeline([item("a", -1), item("b", 366)])).toEqual([]);
  });
});
