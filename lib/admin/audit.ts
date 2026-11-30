import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteDb, type Site } from "@/lib/sites";
import { log } from "@/lib/log";

export type AuditAction =
  | "view_application"
  | "update_status"
  | "add_note"
  | "export_csv"
  | "delete_applicant_data"
  | "send_message"
  | "view_catalog_donor"
  | "invite_member"
  | "change_role"
  | "remove_member"
  | "account_registered"
  | "decision_next_step"
  | "decision_decline"
  | "decision_screening"
  | "no_reply_needed"
  | "reminder_sent";

/** Who did something: the inbox account, plus their id in the site's project if they have one. */
export interface Actor {
  /** Inbox (auth project) user id. */
  userId: string;
  email: string | null;
  /** Same person's account id in the donor site's project, or null. */
  siteUserId: string | null;
}

/**
 * Append to a site's audit_log (or the inbox's own with site = null).
 * `meta.by` always carries the staff email so the site's timeline can name
 * people who don't have an account in that site's project.
 * `meta` must never contain health information.
 */
export async function audit(
  site: Site | null,
  actor: Actor | null,
  action: AuditAction,
  targetId: string | null,
  meta: Record<string, unknown> = {},
) {
  const db = site ? siteDb(site) : createAdminClient();
  const actorId = site ? (actor?.siteUserId ?? null) : (actor?.userId ?? null);
  const { error } = await db.from("audit_log").insert({
    actor_id: actorId,
    action,
    target_id: targetId,
    meta: { ...meta, ...(actor?.email ? { by: actor.email, via: "inbox" } : {}) },
  });
  if (error) log.error("audit insert failed", error, { action, site: site?.key });
}
