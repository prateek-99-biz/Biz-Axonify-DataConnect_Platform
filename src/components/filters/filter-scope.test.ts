import { describe, expect, it } from "vitest";
import { carriedFilters, filterScope } from "./filter-scope";

describe("filterScope", () => {
  it("gives the client list and Portfolio every filter, opening on the last 30 days", () => {
    for (const p of ["/portfolio", "/clients"]) expect(filterScope(p), p).toEqual({ client: true, industry: true, period: true, live: true });
  });
  it("opens Alerts on the last 30 days, with only the period", () => {
    expect(filterScope("/alerts")).toEqual({ client: false, industry: false, period: true, live: true });
  });
  it("gives Compare and the other internal pages only the saved period", () => {
    for (const p of ["/clients/compare", "/csm", "/internal", "/insights", "/insights/leaderboard", "/insights/cost"]) expect(filterScope(p), p).toEqual({ client: false, industry: false, period: true, live: false });
  });
  it("hides the bar on a client profile, which has its own period picker", () => {
    for (const p of ["/clients/384", "/clients/384/anything"]) expect(filterScope(p), p).toEqual({ client: false, industry: false, period: false, live: false });
  });
  it("hides the bar where nothing is filtered", () => {
    for (const p of ["/settings", "/data-reliability", "/how-it-works", "/metrics", "/renewals"]) expect(filterScope(p), p).toEqual({ client: false, industry: false, period: false, live: false });
  });
  it("keeps every filter for a page it does not know", () => expect(filterScope("/something-new")).toEqual({ client: true, industry: true, period: true, live: false }));
});

describe("carriedFilters", () => {
  const sp = new URLSearchParams("client=239&industry=Aviation&period=2026-Q3");
  it("carries the period between pages that keep the saved period", () => {
    expect(carriedFilters(sp, "/insights/health", "/insights/cost")).toBe("client=239&industry=Aviation&period=2026-Q3");
    expect(carriedFilters(sp, "/clients/compare", "/insights/health")).toBe("client=239&industry=Aviation&period=2026-Q3");
  });
  it("leaves the period behind into, out of and from the pages that open on the last 30 days", () => {
    expect(carriedFilters(sp, "/insights/health", "/portfolio")).toBe("client=239&industry=Aviation");
    expect(carriedFilters(sp, "/portfolio", "/insights/health")).toBe("client=239&industry=Aviation");
    expect(carriedFilters(sp, "/clients/239", "/insights/health")).toBe("client=239&industry=Aviation");
  });
  it("carries nothing when nothing is set", () => expect(carriedFilters(new URLSearchParams(), "/portfolio", "/clients")).toBe(""));
});
