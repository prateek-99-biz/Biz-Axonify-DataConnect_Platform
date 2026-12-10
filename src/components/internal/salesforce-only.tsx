import { Badge } from "@/components/ui/primitives";

/** Marks a Salesforce-only account wherever a health or risk badge would otherwise go. */
export function SalesforceOnlyBadge() {
  return <Badge tone="biz" title="Contract data from Salesforce only. There is no Axonify usage data for this account.">Salesforce Only</Badge>;
}

/** Said once at the top of a Salesforce-only account's page, so empty usage is not read as zero use. */
export function SalesforceOnlyNotice() {
  return (
    <p role="note" className="glass flex flex-wrap items-center gap-2 !rounded-xl px-4 py-2 text-xs text-slate-600">
      <SalesforceOnlyBadge />
      <span>
        This account has contract data from Salesforce only. It has no Axonify usage data on this platform, so it has no health,
        participation or knowledge, and it is left out of every portfolio figure, ranking and alert based on usage.
      </span>
    </p>
  );
}
