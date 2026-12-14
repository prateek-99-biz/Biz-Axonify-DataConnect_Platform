"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Select } from "@/components/ui/primitives";

export interface PeriodOption { value: string; label: string }

/**
 * Client 360's period. It opens on the last 30 days (no `period` in the URL); an earlier month, a quarter or a year is
 * picked here. Unlike the global filter bar it writes no cookie, so picking a quarter here leaves the other pages as they are
 * and the next client opened still starts on the last 30 days.
 */
export function ClientPeriodPicker({ value, live, months, quarters, years }: {
  value: string; live: PeriodOption | null; months: PeriodOption[]; quarters: PeriodOption[]; years: PeriodOption[];
}) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();

  function choose(next: string) {
    const params = new URLSearchParams(sp.toString());
    if (next) params.set("period", next);
    else params.delete("period");
    const q = params.toString();
    start(() => router.replace(q ? `${path}?${q}` : path));
  }

  return (
    <label className="flex items-center gap-2 text-xs font-medium text-slate-500" aria-busy={pending}>Period
      <Select aria-label="Period" value={value} onChange={(e) => choose(e.target.value)}>
        {live && <option value="">{live.label}</option>}
        {months.length > 0 && <optgroup label="Month">{months.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
        {quarters.length > 0 && <optgroup label="Quarter">{quarters.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
        {years.length > 0 && <optgroup label="Year">{years.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>}
      </Select>
      {pending && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand" aria-hidden />}
    </label>
  );
}
