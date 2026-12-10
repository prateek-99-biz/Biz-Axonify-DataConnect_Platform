/** The Salesforce values the internal pages rely on, with the label Settings shows when one is missing. */
export const ACCOUNT_FIELDS = [
  ["salesforceAccountId", "Salesforce ID"],
  ["industry", "Industry"],
  ["region", "Region"],
  ["csmName", "CSM"],
  ["csmEmail", "CSM email"],
  ["licenses", "Licences"],
  ["licenseValue", "Licence value"],
  ["contractStart", "Contract start"],
  ["renewalDate", "Renewal date"],
] as const;

export type AccountField = (typeof ACCOUNT_FIELDS)[number][0];
type AccountValues = { [K in AccountField]: string | number | null | undefined };

const blank = (v: string | number | null | undefined) => v == null || (typeof v === "string" && v.trim() === "");

/** The fields a loaded row leaves empty, in column order. A client with no row at all is missing every one. */
export function missingFields(a: AccountValues | null): AccountField[] {
  return ACCOUNT_FIELDS.map(([k]) => k).filter((k) => !a || blank(a[k]));
}

export const fieldLabel = (k: AccountField) => ACCOUNT_FIELDS.find(([f]) => f === k)![1];
