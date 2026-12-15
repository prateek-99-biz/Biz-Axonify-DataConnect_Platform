import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

/** @type {(phase: string) => import('next').NextConfig} */
const nextConfig = (phase) => ({
  serverExternalPackages: ["@google-cloud/bigquery"],
  // Gzip of HTML/JSON is on by default in `next start`; behind a CDN or reverse proxy, let that layer compress instead.
  compress: true,
  poweredByHeader: false,
  // Keep the dev server's route manifests separate from production build output.
  distDir: process.env.NEXT_DIST_DIR || (phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next"),
});
export default nextConfig;
