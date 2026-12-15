import { asOfDay, periodLabel, previousPeriod, type Period } from "@/server/metrics/period";

/**
 * Says what the last 30 days are on the pages that open on them: Axonify's figures on the latest refresh, compared with
 * the 30 days to the end of the month before. `extra` adds what this page leaves out for an unfinished month.
 */
export function LiveNotice({ period, asOf, extra }: { period: Period; asOf: string; extra?: string }) {
  return (
    <p role="note" className="glass !rounded-xl px-4 py-2 text-xs text-slate-600">
      The last 30 days, as Axonify showed them on the {asOfDay(asOf)} refresh, compared with the 30 days to the end of {periodLabel(previousPeriod(period))}. Choose a quarter or a year under Period for the quarterly view.{extra ? ` ${extra}` : ""}
    </p>
  );
}
