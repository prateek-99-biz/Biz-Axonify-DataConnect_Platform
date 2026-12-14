import { describe, expect, it } from "vitest";
import { isMonth, parsePeriodKey, periodKey, periodLabel, periodProgress, previousPeriod, quartersIn, yearAgo } from "./period";
import { monthPeriodRows, monthsIn, previousMonth } from "./features";
import { aggregate } from "./calculations";
import type { ClientMonthRow } from "@/server/data/ports";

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
