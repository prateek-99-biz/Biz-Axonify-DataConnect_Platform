/**
 * How a refresh combines what it read from BigQuery with what is already stored, so a partial result never destroys
 * history. BigQuery can only give knowledge for the latest period and a rolling window of months, and a query can leave
 * a tenant out for a run (a partial load upstream); stored rows are the only copy of what it no longer returns.
 */

/**
 * The stored rows a refresh keeps alongside the fresh ones: every stored row that no fresh row replaces (same key),
 * for clients still configured. Clients taken off the configured list (BQ_TENANT_IDS) are dropped; with no configured
 * list, nothing stored is dropped for that reason.
 */
export function keepSaved<T extends { clientId: string }>(saved: readonly T[], fresh: readonly T[], key: (r: T) => string, configured: ReadonlySet<string> | null): T[] {
  const replaced = new Set(fresh.map(key));
  return saved.filter((r) => !replaced.has(key(r)) && (!configured || configured.has(r.clientId)));
}
