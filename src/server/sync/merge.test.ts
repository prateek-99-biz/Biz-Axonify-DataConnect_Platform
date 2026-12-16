import { describe, expect, it } from "vitest";
import { keepSaved } from "./merge";
import { openMonthAt } from "@/server/metrics/period";
import { idsToRemove } from "./removed-clients";

const row = (clientId: string, period: string, avgKnowledge: number | null = null) => ({ clientId, period, avgKnowledge });
const key = (r: { clientId: string; period: string }) => `${r.clientId}|${r.period}`;

describe("keeping stored rows a refresh does not replace", () => {
  const saved = [row("239", "2026-Q3", 0.82), row("239", "2026-Q4", 0.83), row("352", "2026-Q4", 0.89), row("999", "2026-Q4")];
  it("keeps periods BigQuery no longer returns, with their knowledge", () => {
    const fresh = [row("239", "2026-Q4"), row("352", "2026-Q4")];
    expect(keepSaved(saved, fresh, key, new Set(["239", "352"]))).toEqual([row("239", "2026-Q3", 0.82)]);
  });
  it("keeps a configured tenant that a query left out this time", () => {
    const fresh = [row("239", "2026-Q4")];
    expect(keepSaved(saved, fresh, key, new Set(["239", "352"])).map(key)).toEqual(["239|2026-Q3", "352|2026-Q4"]);
  });
  it("drops a tenant taken off the configured list, and keeps everything when there is no list", () => {
    expect(keepSaved(saved, [], key, new Set(["239"])).map((r) => r.clientId)).toEqual(["239", "239"]);
    expect(keepSaved(saved, [], key, null)).toHaveLength(4);
  });
  it("removes key mappings (and so notes and tasks) only for tenants off the configured list", () => {
    // 352 was missing from this run's client query but is still configured, so its mapping stays.
    expect(idsToRemove(["239", "352", "999", "SF-AKI"], ["239", "352"])).toEqual(["999"]);
  });
});

describe("the month still running at a refresh", () => {
  it("is the refresh's month until its last day", () => {
    expect(openMonthAt("2026-12-15T06:18:00Z")).toBe("2026-12");
    expect(openMonthAt("2026-12-31T22:00:00Z")).toBeNull();
    expect(openMonthAt("2027-02-28T05:00:00Z")).toBeNull();
    expect(openMonthAt("2028-02-28T05:00:00Z")).toBe("2028-02");
  });
});
