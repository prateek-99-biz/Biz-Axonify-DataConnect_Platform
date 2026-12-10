import { describe, expect, it } from "vitest";
import { isSalesforceOnlyId, normalizeClientId, validSalesforceOnlyId } from "./salesforce-only";

describe("Salesforce-only IDs", () => {
  it("are told apart from Axonify tenant IDs", () => {
    expect(isSalesforceOnlyId("SF-AKI")).toBe(true);
    expect(isSalesforceOnlyId("381")).toBe(false);
    expect(isSalesforceOnlyId(null)).toBe(false);
  });
  it("are written in capitals however they were typed; other IDs stay as they are", () => {
    expect(normalizeClientId("sf-almarai")).toBe("SF-ALMARAI");
    expect(normalizeClientId("381")).toBe("381");
  });
  it("allow capitals, digits and hyphens after SF-", () => {
    expect(validSalesforceOnlyId("SF-EMIRATES-NBD")).toBe(true);
    expect(validSalesforceOnlyId("SF-")).toBe(false);
    expect(validSalesforceOnlyId("SF-A B")).toBe(false);
    expect(validSalesforceOnlyId("SF--X")).toBe(false);
  });
});
