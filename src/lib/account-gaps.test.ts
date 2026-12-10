import { describe, expect, it } from "vitest";
import { ACCOUNT_FIELDS, fieldLabel, missingFields } from "./account-gaps";

const full = {
  salesforceAccountId: "0012000000dKLW9", industry: "Retail", region: "UAE-DUBAI", csmName: "A CSM", csmEmail: "csm@example.com",
  licenses: 425, licenseValue: 120963.5, contractStart: "2026-01-01", renewalDate: "2026-12-31",
};

describe("missingFields", () => {
  it("finds nothing missing in a complete row", () => {
    expect(missingFields(full)).toEqual([]);
  });
  it("lists empty and blank values in column order, and keeps a zero", () => {
    expect(missingFields({ ...full, renewalDate: null, industry: "  ", contractStart: undefined, licenses: 0 })).toEqual(["industry", "contractStart", "renewalDate"]);
  });
  it("treats a client with no row as missing everything", () => {
    expect(missingFields(null)).toEqual(ACCOUNT_FIELDS.map(([k]) => k));
  });
  it("labels each field", () => {
    expect(fieldLabel("csmEmail")).toBe("CSM email");
  });
});
