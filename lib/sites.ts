import "server-only";
import { notFound } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { envPrefix, SITE_CONFIGS, type SiteConfig, type SiteInfo } from "@/config/sites";

export type { SiteInfo };
import { env } from "@/lib/env";
import { normalizeUrl } from "@/lib/url";
import { log } from "@/lib/log";

/** A donor website plus what the inbox needs to work it (server only). */
export interface Site extends SiteConfig {
  /** Public origin of the donor site, e.g. https://sterlingdonors.com */
  url: string;
  supabaseUrl: string | null;
  serviceKey: string | null;
  resendKey: string | null;
  emailFrom: string | null;
  /** Where donors' email replies go (Reply-To). */
  replyTo: string;
  connected: boolean;
}

function build(cfg: SiteConfig): Site {
  const p = envPrefix(cfg.key);
  const supabaseUrl = normalizeUrl(env(`${p}SUPABASE_URL`));
  const serviceKey = env(`${p}SERVICE_ROLE_KEY`)?.trim() ?? null;
  return {
    ...cfg,
    url: normalizeUrl(env(`${p}URL`)) ?? `https://${cfg.domain}`,
    supabaseUrl,
    serviceKey,
    resendKey: env(`${p}RESEND_API_KEY`) ?? env("RESEND_API_KEY") ?? null,
    emailFrom: env(`${p}EMAIL_FROM`) ?? null,
    replyTo: env(`${p}REPLY_TO`) ?? cfg.contactEmail,
    connected: !!supabaseUrl && !!serviceKey,
  };
}

/** Every configured site (connected or not), in display order. */
export function allSites(): Site[] {
  return SITE_CONFIGS.map(build);
}

export function connectedSites(): Site[] {
  return allSites().filter((s) => s.connected);
}

export function getSite(key: string | null | undefined): Site | null {
  const cfg = SITE_CONFIGS.find((s) => s.key === key);
  return cfg ? build(cfg) : null;
}

/** For pages: a connected site, or 404. */
export function requireSite(key: string): Site {
  const s = getSite(key);
  if (!s?.connected) notFound();
  return s;
}

export function siteInfo(s: Site): SiteInfo {
  return {
    key: s.key,
    name: s.name,
    domain: s.domain,
    color: s.color,
    url: s.url,
    connected: s.connected,
  };
}

/** Absolute URL on the donor site (portal links in emails). */
export function siteLink(s: Site, path = ""): string {
  return `${s.url}${path}`;
}

const clients = new Map<string, SupabaseClient>();

/**
 * Service-role client for a site's Supabase project. Bypasses RLS — only use
 * after the caller's own permission check (requireStaff / getUserWith).
 */
export function siteDb(s: Site): SupabaseClient {
  if (!s.supabaseUrl || !s.serviceKey) throw new Error(`Site "${s.key}" is not connected`);
  const cacheKey = `${s.key}|${s.supabaseUrl}`;
  let c = clients.get(cacheKey);
  if (!c) {
    c = createClient(s.supabaseUrl, s.serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    clients.set(cacheKey, c);
  }
  return c;
}

const actorCache = new Map<string, { id: string | null; at: number }>();

/**
 * The staff member's own account id inside a site's project (same email), or
 * null. Columns like messages.author_id reference that project's auth.users,
 * so an inbox user id can only be stored when the same person has an account
 * there; otherwise it's left empty and the inbox user is recorded in the
 * audit log (whose actor_id has no foreign key).
 */
export async function siteActorId(
  s: Site,
  email: string | null | undefined,
): Promise<string | null> {
  if (!email) return null;
  const k = `${s.key}|${email.toLowerCase()}`;
  const hit = actorCache.get(k);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.id;
  let id: string | null = null;
  try {
    const { data, error } = await siteDb(s).rpc("user_id_by_email", { p_email: email });
    if (error) throw error;
    id = (data as string | null) ?? null;
  } catch (err) {
    log.warn("siteActorId lookup failed", { site: s.key, message: String(err) });
  }
  actorCache.set(k, { id, at: Date.now() });
  return id;
}

/** Run `fn` for every connected site in parallel; a failing site yields `error`. */
export async function forEachSite<T>(
  fn: (s: Site, db: SupabaseClient) => Promise<T>,
): Promise<{ site: Site; value: T | null; error: string | null }[]> {
  return Promise.all(
    connectedSites().map(async (site) => {
      try {
        return { site, value: await fn(site, siteDb(site)), error: null };
      } catch (err) {
        log.error("site query failed", err, { site: site.key });
        return {
          site,
          value: null,
          error: err instanceof Error ? err.message : "Could not reach this site's database",
        };
      }
    }),
  );
}

/** For API routes under /api/admin/s/[site]: the connected site, or null (-> 404). */
export async function siteFromParams(params: Promise<{ site: string }>): Promise<Site | null> {
  const { site } = await params;
  const s = getSite(site);
  return s?.connected ? s : null;
}
