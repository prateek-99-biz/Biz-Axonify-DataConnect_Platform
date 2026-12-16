import { describe, expect, it } from "vitest";
import { safeCallbackUrl } from "./safe-redirect";

describe("safeCallbackUrl", () => {
  it("keeps same-site paths", () => {
    expect(safeCallbackUrl("/clients")).toBe("/clients");
    expect(safeCallbackUrl("/qbr?client=324&from=2026-01")).toBe("/qbr?client=324&from=2026-01");
    expect(safeCallbackUrl("/")).toBe("/");
  });

  it("rejects anything that could leave the site", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "evil", "", "/\t/evil.example", "/\n/evil.example", "/%09/evil.example".replace("%09", "\t"), "/\r\n//evil.example"]) {
      expect(safeCallbackUrl(bad)).toBe("/portfolio");
    }
    expect(safeCallbackUrl(undefined)).toBe("/portfolio");
    expect(safeCallbackUrl(null, "/qbr")).toBe("/qbr");
  });

  it("keeps an encoded tab as harmless text in the path", () => {
    // %09 stays encoded, so the browser does not strip it and the path stays on this site.
    expect(safeCallbackUrl("/%09/evil.example")).toBe("/%09/evil.example");
  });
});
