import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl } from "@/config/site";
import { siteDb, type Site } from "@/lib/sites";
import type { SupabaseClient } from "@supabase/supabase-js";

/** The inbox's own project, or a donor site's. */
const dbFor = (site?: Site): SupabaseClient => (site ? siteDb(site) : createAdminClient());

/** Find an auth user by email (service role only) — in the inbox's project, or a site's. */
export async function findUserIdByEmail(email: string, site?: Site): Promise<string | null> {
  const admin = dbFor(site);
  const { data, error } = await admin.rpc("user_id_by_email", { p_email: email });
  if (error) throw error;
  return (data as string | null) ?? null;
}

/** Find or create a passwordless auth user; `created` is true for a brand-new account. */
export async function ensureUserDetailed(
  email: string,
  site?: Site,
): Promise<{ id: string; created: boolean }> {
  const existing = await findUserIdByEmail(email, site);
  if (existing) return { id: existing, created: false };
  const admin = dbFor(site);
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser returned no user");
  return { id: data.user.id, created: true };
}

/** Find or create a passwordless auth user for this email. */
export async function ensureUser(email: string): Promise<string> {
  return (await ensureUserDetailed(email)).id;
}

/**
 * Generate a one-time sign-in link that lands on our /auth/confirm route
 * (server-side token verification, works with cookie-based SSR sessions).
 */
export async function createMagicLink(email: string, next = "/admin"): Promise<string> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) throw error ?? new Error("generateLink failed");
  const params = new URLSearchParams({
    token_hash: data.properties.hashed_token,
    type: "magiclink",
    next,
  });
  return siteUrl(`/auth/confirm?${params.toString()}`);
}

/** Only allow same-site relative redirects. */
export function safeNext(next: string | null | undefined, fallback = "/admin"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
    return fallback;
  return next;
}
