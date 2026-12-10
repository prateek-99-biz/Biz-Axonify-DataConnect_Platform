import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { getAdapters } from "@/server/data";
import { homePathFor } from "@/server/services/accounts";
import { isRefreshResult } from "@/lib/refresh-results";

/** The front door: a CSM goes to their own accounts, everyone else to the portfolio. A refresh result is passed along so it still shows. */
export default async function Home({ searchParams }: { searchParams: Promise<{ refresh?: string; clients?: string }> }) {
  const session = await auth();
  const clients = await getAdapters().analytics.listClients();
  const path = session?.user && clients.status === "ok" ? homePathFor(session.user.email, clients.data) : "/portfolio";
  const { refresh, clients: count } = await searchParams;
  if (!isRefreshResult(refresh ?? null)) redirect(path);
  const q = new URLSearchParams({ refresh: refresh! });
  if (count && /^\d+$/.test(count)) q.set("clients", count);
  redirect(`${path}?${q}`);
}
