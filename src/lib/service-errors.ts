/**
 * Telling the error page that the database could not be reached. Next.js hides a server error's message from the browser
 * but passes on a digest the error already carries, so this marker survives and the page can say what happened.
 */
export const DATA_SERVICE_DOWN = "DATA_SERVICE_UNAVAILABLE";

/** Prisma's ways of saying the database is out of reach (network blocked, server down, pool exhausted, Supabase's connection cap), not a bad query. */
export function isDatabaseUnreachable(error: unknown): boolean {
  const e = error as { name?: string; code?: string; errorCode?: string; message?: string } | null | undefined;
  if (!e) return false;
  if (e.name === "PrismaClientInitializationError") return true;
  if (["P1001", "P1002", "P1008", "P1017", "P2024"].includes(e.code ?? e.errorCode ?? "")) return true;
  return /Can't reach database server|Server has closed the connection|Timed out fetching a new connection|EMAXCONN|max clients reached/i.test(e.message ?? "");
}

export function dataServiceDown(cause: unknown): Error & { digest: string } {
  return Object.assign(new Error("The database could not be reached.", { cause }), { digest: DATA_SERVICE_DOWN });
}

export const isDataServiceDown = (error: { digest?: string } | null | undefined) => !!error?.digest?.startsWith(DATA_SERVICE_DOWN);
