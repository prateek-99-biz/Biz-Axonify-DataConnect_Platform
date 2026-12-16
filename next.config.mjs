import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

/**
 * Sent with every response. No page is meant to be shown inside another site, so framing is refused (clickjacking on
 * Settings' role and import controls); browsers must not guess content types; other sites get only our origin as the
 * referrer; and features the dashboard never uses are switched off. A full content security policy would need nonces
 * for the inline theme script, so only frame-ancestors is set for now.
 */
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

/** @type {(phase: string) => import('next').NextConfig} */
const nextConfig = (phase) => ({
  serverExternalPackages: ["@google-cloud/bigquery"],
  // Gzip of HTML/JSON is on by default in `next start`; behind a CDN or reverse proxy, let that layer compress instead.
  compress: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // Keep the dev server's route manifests separate from production build output.
  distDir: process.env.NEXT_DIST_DIR || (phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next"),
});
export default nextConfig;
