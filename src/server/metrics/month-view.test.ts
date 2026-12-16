import { describe, expect, it } from "vitest";
import { isMonth, parsePeriodKey, periodChoices, periodKey, periodLabel, periodProgress, previousPeriod, quartersIn, yearAgo } from "./period";
import { monthPeriodRows, monthsIn, previousMonth, withMonthlyParticipation } from "./features";
import { aggregate } from "./calculations";
import type { ClientMonthRow, ClientPeriodRow, ClientSummary } from "@/server/data/ports";
import { buildPortfolio, deriveAlerts } from "@/server/services/portfolio";
import { declineStreak } from "@/server/services/accounts";

const month = (o: Partial<ClientMonthRow> & { month: string }): ClientMonthRow => ({
  clientId: "239", activeUsers: 100, loggedInUsers: 70, trainingUsers: 60, learningSeconds: 0, maxQueries: 0, maxUsers: 0, maxGrounded: 0,
  maxRated: 0, maxNegative: 0, gameUsers: 0, gamesPlayed: 0, rewardUsers: 0, recognitionsSent: 0, recognitionUsers: 0, broadcastsSent: 0,
  commsReachUsers: 0, commsResponseUsers: 0, chatMessages: 0, chatUsers: 0, communityUsers: 0, discoverUsers: 0, tasksCompleted: 0,
  taskUsers: 0, formsSubmitted: 0, formUsers: 0, eventAttendees: 0, ...o,
});

describe("month periods (Client 360)", () => {
  it("reads month keys only when asked, so the quarterly pages never get one", () => {
    expect(parsePeriodKey("2026-12")).toBeNull();
    expect(parsePeriodKey("2026-12", { months: true })).toEqual({ year: 2026, quarter: null, month: 12 });
    expect(parsePeriodKey("2026-Q4", { months: true })).toEqual({ year: 2026, quarter: 4 });
    expect(parsePeriodKey("2026-13", { months: true })).toBeNull();
  });

  it("keys, labels and steps months like quarters", () => {
    const dec = parsePeriodKey("2026-12", { months: true })!;
    expect(isMonth(dec)).toBe(true);
    expect(periodKey(dec)).toBe("2026-12");
    expect(periodLabel(dec)).toBe("Dec 2026");
    expect(periodKey(previousPeriod(dec))).toBe("2026-11");
    expect(periodKey(previousPeriod({ year: 2026, quarter: null, month: 1 }))).toBe("2025-12");
    expect(periodKey(yearAgo(dec))).toBe("2025-12");
    expect(quartersIn(dec)).toEqual(["2026-12"]);
    expect(monthsIn(dec)).toEqual(["2026-12"]);
    expect(previousMonth("2027-01")).toBe("2026-12");
  });

  it("treats a month as a whole 30-day window, never as part of a period", () => {
    expect(periodProgress({ year: 2026, quarter: null, month: 12 }, "2026-12-14T08:00:00Z").fraction).toBe(1);
  });
});

describe("monthPeriodRows", () => {
  // jlearning on 2026-12-14: AdminZone listed 8,972 users (not deleted), 8,606 of them active, 5,597 trained in the last 30 days.
  const rows = monthPeriodRows([
    month({ month: "2026-11", activeUsers: 8624, trainingUsers: 5585, registeredUsers: 9184, retainedUsers: 8043 }),
    month({ month: "2026-12", activeUsers: 8606, trainingUsers: 5597, registeredUsers: 8972, retainedUsers: 8297, knowledgeLearners: 7219, avgKnowledge: 0.8388 }),
  ]);

  it("gives a month the same metrics as a quarter", () => {
    const m = aggregate(rows, ["2026-12"]);
    expect(m.registeredUsers).toBe(8972);
    expect(m.engagementRate).toBeCloseTo(8606 / 8972, 6);
    expect(m.participationRate).toBeCloseTo(5597 / 8606, 6);
    expect(m.retentionRate).toBeCloseTo(8297 / 8624, 6);
    expect(m.avgKnowledge).toBeCloseTo(0.8388, 6);
    expect(m.healthScore).toBeCloseTo(50 * (5597 / 8606 + 0.8388), 6);
  });

  it("has no retention for the first month and no knowledge where none was captured", () => {
    const nov = aggregate(rows, ["2026-11"]);
    expect(nov.retentionRate).toBeNull();
    expect(nov.avgKnowledge).toBeNull();
  });

  it("leaves feature adoption out of a month that is not over, whose feature counts cover only part of it", () => {
    const [open] = monthPeriodRows([month({ month: "2026-12", registeredUsers: 120, maxUsers: 50 })], "2026-12");
    expect(aggregate([open], ["2026-12"]).featureAdoption).toBeNull();
    const [done] = monthPeriodRows([month({ month: "2026-11", registeredUsers: 120, maxUsers: 50 })], "2026-12");
    expect(aggregate([done], ["2026-11"]).featureAdoption).toBeCloseTo(2 / 12, 6);
  });

  it("does not invent registered users or retention for rows saved before the month columns", () => {
    const [old, next] = monthPeriodRows([month({ month: "2026-10" }), month({ month: "2026-11", retainedUsers: 0 })]);
    expect(old.registeredUsers).toBe(100);
    expect(aggregate([old, next], ["2026-11"]).retentionRate).toBeNull();
  });
});

describe("the live pages (client list, Portfolio, Alerts)", () => {
  const months = [
    month({ month: "2026-11", registeredUsers: 120, activeUsers: 100, trainingUsers: 70, retainedUsers: 90 }),
    month({ month: "2026-12", registeredUsers: 118, activeUsers: 100, trainingUsers: 60, retainedUsers: 95, knowledgeLearners: 50, avgKnowledge: 0.8 }),
  ];
  const quarter = (period: string, participation: number): ClientPeriodRow => ({
    clientId: "239", period, registeredUsers: 130, activeUsers: 110, trainingUsers: Math.round(110 * participation), knowledgeLearners: 0,
    avgKnowledge: null, retainedUsers: 0, previousActiveUsers: 0, sessions: 0, featuresAvailable: 12, featuresUsed: 6,
  });
  const clients: ClientSummary[] = [{ id: "239", name: "jlearning", industry: "Hospitality", csmEmail: "", csmName: "", axonifyTenantId: "239", salesforceAccountId: null }];

  it("reads a month's figures from the monthly rows and keeps the quarterly trend, up to the month's quarter", () => {
    const dec = { year: 2026, quarter: null, month: 12 };
    const view = buildPortfolio(clients, monthPeriodRows(months, "2026-12"), { client: null, industry: null, period: dec }, [quarter("2026-Q3", 0.7), quarter("2026-Q4", 0.6), quarter("2027-Q1", 0.5)]);
    expect(view.kpis.current.registeredUsers).toBe(118);
    expect(view.kpis.current.participationRate).toBeCloseTo(0.6);
    expect(view.kpis.previous.participationRate).toBeCloseTo(0.7);
    expect(view.kpis.current.featureAdoption).toBeNull();
    expect(view.trend.map((t) => t.period)).toEqual(["2026-Q3", "2026-Q4"]);
    expect(view.clients[0].declining).toBe(true);
  });

  it("offers the last 30 days, then earlier months, quarters and years", () => {
    const c = periodChoices({ asOf: "2026-12-14T10:40:00Z", liveMonth: "2026-12", availableMonths: ["2026-10", "2026-11", "2026-12"], availablePeriods: ["2025-Q4", "2026-Q1", "2026-Q4"] });
    expect(c.live).toEqual({ value: "", label: "Last 30 days (to 14 Dec)" });
    expect(c.months.map((o) => o.label)).toEqual(["Nov 2026", "Oct 2026"]);
    expect(c.quarters.map((o) => o.value)).toEqual(["2026-Q4", "2026-Q1", "2025-Q4"]);
    expect(c.years.map((o) => o.label)).toEqual(["FY 2026", "FY 2025"]);
    expect(periodChoices({ asOf: "2026-12-14T10:40:00Z", liveMonth: null, availableMonths: [], availablePeriods: ["2026-Q4"] }).live).toBeNull();
  });
});

describe("Average Participation (logged in ÷ active)", () => {
  it("is the month's logged-in share for a month, beside training participation", () => {
    const [dec] = monthPeriodRows([month({ month: "2026-12", activeUsers: 8606, loggedInUsers: 6021, trainingUsers: 5597 })]);
    const m = aggregate([dec], ["2026-12"]);
    expect(m.loggedInRate).toBeCloseTo(0.6996, 4);
    expect(m.participationRate).toBeCloseTo(0.6504, 4);
  });

  it("adds a quarter's months, and is missing for quarters with no monthly data", () => {
    const q = (period: string): ClientPeriodRow => ({
      clientId: "239", period, registeredUsers: 130, activeUsers: 110, trainingUsers: 80, knowledgeLearners: 0, avgKnowledge: null,
      retainedUsers: 0, previousActiveUsers: 0, sessions: 0, featuresAvailable: 0, featuresUsed: 0,
    });
    const rows = withMonthlyParticipation([q("2026-Q4"), q("2024-Q2")], [
      month({ month: "2026-10", activeUsers: 100, loggedInUsers: 70 }),
      month({ month: "2026-11", activeUsers: 100, loggedInUsers: 80 }),
    ]);
    expect(aggregate(rows, ["2026-Q4"]).loggedInRate).toBeCloseTo(0.75);
    expect(aggregate(rows, ["2024-Q2"]).loggedInRate).toBeNull();
  });
});

describe("comparing periods only on the same participation formula", () => {
  // 2025 has monthly figures (16% monthly share); 2024 has only the quarterly fallback (anyone who trained: 34%).
  const q = (period: string, trained: number, monthly: boolean): ClientPeriodRow => ({
    clientId: "239", period, registeredUsers: 120, activeUsers: 100, trainingUsers: trained, knowledgeLearners: 50, avgKnowledge: 0.8,
    retainedUsers: 0, previousActiveUsers: 0, sessions: 0, featuresAvailable: 0, featuresUsed: 0,
    ...(monthly ? { monthActiveSum: 300, monthTrainingSum: 48, monthLoggedInSum: 120 } : {}),
  });
  const rows = [1, 2, 3, 4].flatMap((n) => [q(`2024-Q${n}`, 34, false), q(`2025-Q${n}`, 34, true)]);
  const clients: ClientSummary[] = [{ id: "239", name: "jlearning", industry: "Hospitality", csmEmail: "", csmName: "", axonifyTenantId: "239", salesforceAccountId: null }];

  it("shows no change, decline or alert between a monthly year and a quarterly-fallback year", () => {
    const view = buildPortfolio(clients, rows, { client: null, industry: null, period: { year: 2025, quarter: null } });
    expect(view.kpis.current.participationRate).toBeCloseTo(0.16);
    expect(view.kpis.previous.participationRate).toBeNull();
    expect(view.kpis.previous.healthScore).toBeNull();
    expect(view.clients[0].participationDelta.abs).toBeNull();
    expect(view.clients[0].declining).toBe(false);
    expect(deriveAlerts(view, { year: 2025, quarter: null })).toEqual([]);
  });

  it("still compares two periods on the same formula", () => {
    const view = buildPortfolio(clients, rows, { client: null, industry: null, period: { year: 2025, quarter: 2 } });
    expect(view.clients[0].participationDelta.abs).toBeCloseTo(0);
    expect(view.kpis.previous.healthScore).not.toBeNull();
  });

  it("does not count the step from the fallback to the monthly share as a decline", () => {
    expect(declineStreak(rows, { year: 2025, quarter: 1 })).toBe(0);
  });
});
