import { describe, expect, it } from "vitest";
import type { ClientMilestoneRow, ClientPathRow } from "@/server/data/ports";
import { milestonesByMonth, milestonesByName, milestoneTotals, pathTotals } from "./paths";
import { toMilestoneRow, toPathRow } from "@/server/data/adapters/bigquery";

const path = (o: Partial<ClientPathRow>): ClientPathRow => ({
  clientId: "239", programId: "1", programName: "Accelerated Learning", programStatus: "Released", startDate: null, endDate: null,
  assignedUsers: 178, notStarted: 47, inProgress: 10, completed: 121, avgProgress: 0.703, avgDaysToComplete: 48.9, ...o,
});
// jlearning's "Housekeeping Rooms College: Module 1 Completed!" in AdminZone's Milestones report on 2026-12-15.
const ms = (month: string, onTime: number, late: number, notCompleted: number, onTimeDays: number, lateDays: number): ClientMilestoneRow => ({
  clientId: "239", milestoneId: "7367", milestone: "Housekeeping Rooms College: Module 1 Completed!", program: "Jumeirah Rooms Housekeeping E-Learning",
  daysAllowed: 13, month, onTime, late, notCompleted, legacy: 0, onTimeDays, lateDays,
});

describe("assigned paths", () => {
  it("adds paths up as people-path pairs, weighting progress by people assigned", () => {
    const t = pathTotals([path({}), path({ programId: "2", programName: "Jumeirah Circle", assignedUsers: 33, notStarted: 20, inProgress: 10, completed: 3, avgProgress: 0.192 })]);
    expect(t).toMatchObject({ paths: 2, assigned: 211, notStarted: 67, inProgress: 20, completed: 124 });
    expect(t.completionRate).toBeCloseTo(124 / 211);
    expect(t.avgProgress).toBeCloseTo((0.703 * 178 + 0.192 * 33) / 211);
  });
  it("has no rates with nothing assigned", () => expect(pathTotals([]).completionRate).toBeNull());
  it("reads BigQuery rows, wrapped numbers and missing values included", () => {
    expect(toPathRow({ tenant_id: 239, program_id: "30261", program_name: "Accelerated Learning", program_status: "Released", start_date: { value: "2024-05-14" },
      end_date: null, assigned_users: 178, not_started: 47, in_progress: 10, completed: 121, avg_progress: 0.703, avg_days_to_complete: null }))
      .toMatchObject({ clientId: "239", programId: "30261", startDate: "2024-05-14", endDate: null, assignedUsers: 178, avgDaysToComplete: null });
  });
});

describe("milestones", () => {
  const rows = [ms("2026-01", 69, 69, 10, 400, 8300), ms("2026-02", 14, 19, 6, 90, 3076)];
  it("works out AdminZone's % completed on time and average days", () => {
    const jan = milestoneTotals(rows, ["2026-01"]);
    expect(jan.due).toBe(148);
    expect(jan.onTimeRate).toBeCloseTo(0.4662, 4);
    expect(jan.avgDaysOnTime).toBeCloseTo(5.8, 1);
    expect(jan.avgDaysLate).toBeCloseTo(120.3, 1);
  });
  it("leaves legacy completions out of the milestones due, as the published formula does", () => {
    const t = milestoneTotals([{ ...ms("2026-03", 10, 0, 0, 50, 0), legacy: 10 }]);
    expect(t.due).toBe(10);
    expect(t.onTimeRate).toBe(1);
    expect(t.legacy).toBe(10);
  });
  it("adds up the months of a period, and leaves empty months as zeros", () => {
    expect(milestoneTotals(rows, ["2026-01", "2026-02", "2026-03"]).onTime).toBe(83);
    expect(milestonesByMonth(rows, ["2026-02", "2026-03"]).map((m) => m.due)).toEqual([39, 0]);
    expect(milestonesByName(rows, ["2026-01", "2026-02"])).toMatchObject([{ milestoneId: "7367", onTime: 83, late: 88, notCompleted: 16 }]);
  });
  it("reads BigQuery rows", () => {
    expect(toMilestoneRow({ tenant_id: 239, milestone_id: "7367", milestone: "M1", program: "P", days_allowed: 13, month: "2026-01", on_time: 69, late: 69, not_completed: 10, legacy: 0, on_time_days: 400, late_days: 8300 }))
      .toEqual({ clientId: "239", milestoneId: "7367", milestone: "M1", program: "P", daysAllowed: 13, month: "2026-01", onTime: 69, late: 69, notCompleted: 10, legacy: 0, onTimeDays: 400, lateDays: 8300 });
  });
});
