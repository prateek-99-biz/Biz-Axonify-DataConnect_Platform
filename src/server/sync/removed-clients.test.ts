import { describe, expect, it } from "vitest";
import { idsToRemove } from "./removed-clients";

describe("what a refresh removes", () => {
  it("removes tenants that are no longer kept", () => {
    expect(idsToRemove(["174", "303", "324"], ["174", "324"])).toEqual(["303"]);
  });
  it("never removes a Salesforce-only account, kept or not", () => {
    expect(idsToRemove(["174", "SF-ALMARAI", "SF-ENBD", "303"], ["174"])).toEqual(["303"]);
  });
  it("removes nothing when everything stored is kept", () => {
    expect(idsToRemove(["174", "SF-AKI"], ["174"])).toEqual([]);
  });
});
