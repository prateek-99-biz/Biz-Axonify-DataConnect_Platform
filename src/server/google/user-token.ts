import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The admin's one-hour Google token for the length of one sync, held in memory for that request only. Every BigQuery
 * client made while it is set signs in with it; nothing writes it to the database, a cookie or a log.
 * No server-only import: the laptop's `npm run sync` loads the BigQuery client outside Next.js.
 */
const store = new AsyncLocalStorage<string>();

export const withGoogleToken = <T>(accessToken: string, fn: () => Promise<T>): Promise<T> => store.run(accessToken, fn);
export const currentGoogleToken = (): string | undefined => store.getStore();
