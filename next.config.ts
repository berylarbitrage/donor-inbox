import type { NextConfig } from "next";
import { normalizeUrl } from "./lib/url";

const isDev = process.env.NODE_ENV !== "production";

// Supabase projects the browser talks to: the inbox's own (sign-in) and every
// donor site's (photos, documents and attachment uploads use signed URLs on
// those hosts). *.supabase.co covers projects added later without a rebuild.
const siteHosts = Object.entries(process.env)
  .filter(([k]) => /^SITE_[A-Z0-9_]+_SUPABASE_URL$/.test(k) || k === "NEXT_PUBLIC_SUPABASE_URL")
  .map(([, v]) => normalizeUrl(v))
  .filter((v): v is string => !!v);
const supabase = [...new Set(["https://*.supabase.co", ...siteHosts])].join(" ");
const supabaseWs = supabase.replace(/https?:\/\//g, (m) => (m === "https://" ? "wss://" : "ws://"));

// Content Security Policy. Internal tool: no analytics or third-party scripts.
// 'unsafe-inline' for scripts is required by Next.js inline bootstrapping unless nonces are used.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase}`,
  `media-src 'self' blob: ${supabase}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabaseWs}`,
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
]
  .join("; ")
  .replace(/\s{2,}/g, " ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  },
  // Internal system: never cache, never index.
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: import.meta.dirname,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/(admin|api|register|auth)/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
