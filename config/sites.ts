/**
 * The donor websites this inbox manages. Every site is its own Next.js app with
 * its own Supabase project; they all share the same database schema, so the
 * inbox can read and work each one directly with that project's secret key.
 *
 * Names / domains / colours live here. Secrets come from environment
 * variables (see README → "Connect a site"):
 *
 *   SITE_<KEY>_SUPABASE_URL          e.g. https://abcd.supabase.co
 *   SITE_<KEY>_SERVICE_ROLE_KEY      that project's secret (service_role) key
 *   SITE_<KEY>_RESEND_API_KEY        optional, falls back to RESEND_API_KEY
 *   SITE_<KEY>_EMAIL_FROM            optional, e.g. hello@sterlingdonors.com
 *   SITE_<KEY>_URL                   optional, overrides https://<domain>
 *   SITE_<KEY>_REPLY_TO              optional, where donor replies to emails go
 *
 * <KEY> is the upper-case key below, e.g. SITE_STERLING_SUPABASE_URL.
 * A site without SUPABASE_URL + SERVICE_ROLE_KEY shows as "not connected".
 */
export interface SiteConfig {
  /** Short id used in URLs (/admin/s/<key>) and env vars. */
  key: string;
  name: string;
  domain: string;
  contactEmail: string;
  /** Brand colour for badges in the inbox. */
  color: string;
}

export const SITE_CONFIGS: readonly SiteConfig[] = [
  {
    key: "commonthread",
    name: "Common Thread Donors",
    domain: "commonthreaddonors.com",
    contactEmail: "info@commonthreaddonors.com",
    color: "#c0485b",
  },
  {
    key: "goodbeginnings",
    name: "Good Beginnings Club",
    domain: "goodbeginningsclub.com",
    contactEmail: "info@goodbeginningsclub.com",
    color: "#c2477b",
  },
  {
    key: "kindred",
    name: "Kindred Beginnings",
    domain: "kindredbeginnings.com",
    contactEmail: "info@kindredbeginnings.com",
    color: "#4f7a32",
  },
  {
    key: "sterling",
    name: "Sterling Donors",
    domain: "sterlingdonors.com",
    contactEmail: "info@sterlingdonors.com",
    color: "#0f3d2e",
  },
  {
    key: "futurefamily",
    name: "Future Family Donors",
    domain: "futurefamilydonors.com",
    contactEmail: "info@futurefamilydonors.com",
    color: "#ff7a59",
  },
] as const;

/** Safe subset of a site for client components (no secrets). */
export interface SiteInfo {
  key: string;
  name: string;
  domain: string;
  color: string;
  url: string;
  connected: boolean;
}

/** Inbox page path for a site, e.g. sitePath("sterling", "/referrals"). */
export const sitePath = (key: string, path = "") => `/admin/s/${key}${path}`;
/** Inbox API path for a site. */
export const siteApi = (key: string, path: string) => `/api/admin/s/${key}${path}`;

export const SITE_KEY_RE = /^[a-z0-9-]{2,32}$/;

/** Upper-case env prefix for a site key: "sterling" -> "SITE_STERLING_". */
export const envPrefix = (key: string) => `SITE_${key.toUpperCase().replace(/-/g, "_")}_`;
