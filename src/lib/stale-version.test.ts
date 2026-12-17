import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isStaleVersionError, reloadForNewVersion, UPDATE_NOTICE } from "./stale-version";
import { dataServiceDown, isDatabaseUnreachable, isDataServiceDown } from "./service-errors";

describe("isStaleVersionError", () => {
  it("recognises a page left open across a deploy", () => {
    expect(isStaleVersionError(new Error('Server Action "6003ca82d13a0ba1ab7a36c54463f5d18d7ff2d11b" was not found on the server.'))).toBe(true);
    expect(isStaleVersionError(Object.assign(new Error("Loading chunk 7088 failed."), { name: "ChunkLoadError" }))).toBe(true);
    expect(isStaleVersionError(new Error("Loading CSS chunk app-layout failed"))).toBe(true);
  });
  it("leaves every other error alone", () => {
    expect(isStaleVersionError(new Error("Cannot read properties of null"))).toBe(false);
    expect(isStaleVersionError(null)).toBe(false);
    expect(isStaleVersionError(undefined)).toBe(false);
  });
});

describe("reloadForNewVersion", () => {
  const store = new Map<string, string>();
  const reload = vi.fn();
  beforeEach(() => {
    store.clear();
    reload.mockClear();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    vi.stubGlobal("window", { location: { reload } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reloads once and leaves a note for the reloaded page", () => {
    expect(reloadForNewVersion(1_000_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(store.get(UPDATE_NOTICE)).toBe("1");
  });
  it("does not reload again within 30 seconds, so it can never loop", () => {
    reloadForNewVersion(1_000_000);
    expect(reloadForNewVersion(1_010_000)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reloadForNewVersion(1_040_001)).toBe(true);
  });
});

describe("database outage marker", () => {
  it("recognises Prisma's ways of saying the database is out of reach", () => {
    expect(isDatabaseUnreachable(Object.assign(new Error("Can't reach database server at `x:5432`"), { name: "PrismaClientInitializationError" }))).toBe(true);
    expect(isDatabaseUnreachable({ code: "P1001" })).toBe(true);
    expect(isDatabaseUnreachable({ message: "Server has closed the connection." })).toBe(true);
    expect(isDatabaseUnreachable({ name: "PrismaClientUnknownRequestError", message: "FATAL: (EMAXCONNSESSION) max clients reached in session mode" })).toBe(true);
    expect(isDatabaseUnreachable({ code: "P2002", message: "Unique constraint failed" })).toBe(false);
  });
  it("carries a digest the error page can read, since Next.js hides the message", () => {
    const e = dataServiceDown(new Error("cause"));
    expect(isDataServiceDown(e)).toBe(true);
    expect(isDataServiceDown({ digest: "1234567" })).toBe(false);
    expect(isDataServiceDown(undefined)).toBe(false);
  });
});
