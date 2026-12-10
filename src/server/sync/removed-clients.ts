import { isSalesforceOnlyId } from "@/lib/salesforce-only";

/**
 * Which stored client IDs a refresh deletes: those no longer on the list it keeps. Salesforce-only accounts (SF- IDs)
 * never come from Axonify, so no refresh may delete them, nor their key mapping (which their notes and tasks hang on).
 */
export function idsToRemove(stored: readonly string[], keep: readonly string[]): string[] {
  const kept = new Set(keep);
  return stored.filter((id) => !kept.has(id) && !isSalesforceOnlyId(id));
}
