/**
 * Post-login redirects may only go to a path on this site. "//host" and "/\host" are rejected because browsers read
 * a backslash as a slash, and so is any control character: browsers delete tabs and newlines from an address, so
 * "/<tab>/host" would become "//host", a link to another site. What is left is parsed against a placeholder origin
 * and must still be on it.
 */
export function safeCallbackUrl(url: string | null | undefined, fallback = "/portfolio"): string {
  if (!url || !url.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(url)) return fallback;
  let parsed: URL;
  try {
    parsed = new URL(url, "http://x");
  } catch {
    return fallback;
  }
  if (parsed.origin !== "http://x") return fallback;
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
