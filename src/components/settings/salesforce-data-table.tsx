import type { ReactNode } from "react";
import { Badge } from "@/components/ui/primitives";
import { SalesforceOnlyBadge } from "@/components/internal/salesforce-only";
import { fieldLabel, missingFields, type AccountField } from "@/lib/account-gaps";
import { isSampleId } from "@/lib/sample-accounts";
import { fmtNumber } from "@/lib/utils";
import type { ListedAccount } from "@/server/services/salesforce-accounts";

const utc = (d: Date) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** A loaded value, or an amber dash where the import left it empty, so gaps stand out. */
function Value({ v, field, missing }: { v: ReactNode; field: AccountField; missing: AccountField[] }) {
  return missing.includes(field) ? <span className="text-amber-600 dark:text-amber-300" title={`${fieldLabel(field)} not loaded`}>—</span> : <>{v}</>;
}

/**
 * Read-only view of every client's Salesforce row as it is stored now, with the gaps marked. Editing still happens
 * through Download CSV and import, so this table and the file can never disagree.
 */
export function SalesforceDataTable({ rows }: { rows: ListedAccount[] }) {
  const withGaps = rows.map((r) => ({ ...r, missing: missingFields(r.account) }));
  const notLoaded = withGaps.filter((r) => !r.account);
  const incomplete = withGaps.filter((r) => r.account && r.missing.length > 0);

  return (
    <>
      <p className="px-4 pt-3 text-xs text-slate-600">
        {rows.length === 0
          ? "No clients to show."
          : notLoaded.length === 0 && incomplete.length === 0
            ? `All ${rows.length} accounts have every value loaded.`
            : [
                notLoaded.length ? `${notLoaded.length} with nothing loaded (${notLoaded.map((r) => r.name || r.id).join(", ")})` : "",
                incomplete.length ? `${incomplete.length} missing some values, shown as amber dashes` : "",
              ].filter(Boolean).join("; ") + "."}
      </p>
      <div className="overflow-x-auto px-1 pb-2 pt-2">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="text-left text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-3 py-2 font-semibold">Client</th>
              <th className="px-3 py-2 font-semibold">CSM</th>
              <th className="px-3 py-2 font-semibold">Industry</th>
              <th className="px-3 py-2 font-semibold">Region</th>
              <th className="px-3 py-2 text-right font-semibold">Licences</th>
              <th className="px-3 py-2 text-right font-semibold">Annual Value</th>
              <th className="px-3 py-2 font-semibold">Contract</th>
              <th className="px-3 py-2 font-semibold">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line [&_td]:whitespace-nowrap">
            {withGaps.map(({ id, name, salesforceOnly, account: a, updatedAt, missing }) => (
              <tr key={id} className="align-top">
                <td className="px-3 py-2">
                  <span className="font-semibold">{name || id}</span>
                  <span className="ml-1.5 text-xs text-slate-500">{id}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {salesforceOnly && <SalesforceOnlyBadge />}
                    {!a && <Badge tone="warn">Not Loaded</Badge>}
                    {a && isSampleId(a.salesforceAccountId) && <Badge tone="warn">Sample Data</Badge>}
                  </span>
                  {a && <span className="block text-[11px] text-slate-500">SF ID <Value v={a.salesforceAccountId} field="salesforceAccountId" missing={missing} /></span>}
                </td>
                <td className="px-3 py-2">
                  <Value v={a?.csmName} field="csmName" missing={missing} />
                  <span className="block text-[11px] text-slate-500"><Value v={a?.csmEmail} field="csmEmail" missing={missing} /></span>
                </td>
                <td className="px-3 py-2"><Value v={a?.industry} field="industry" missing={missing} /></td>
                <td className="px-3 py-2"><Value v={a?.region} field="region" missing={missing} /></td>
                <td className="px-3 py-2 text-right tabular-nums"><Value v={fmtNumber(a?.licenses)} field="licenses" missing={missing} /></td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums"><Value v={a ? `${a.currency} ${fmtNumber(a.licenseValue, 2)}` : null} field="licenseValue" missing={missing} /></td>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                  <Value v={a?.contractStart} field="contractStart" missing={missing} /> → <Value v={a?.renewalDate} field="renewalDate" missing={missing} />
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500" title={updatedAt ? utc(updatedAt) : undefined}>{updatedAt ? updatedAt.toISOString().slice(0, 10) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
