import "server-only";
import { createElement } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmailResult } from "@/lib/email";
import { fillTemplate } from "@/lib/messages/templates";
import CoordinatorMessageEmail from "@/emails/coordinator-message";
import { siteLink, type Site } from "@/lib/sites";
import { linkAttachments, signedAttachmentLinks } from "@/lib/messages/attachments";

export interface MessageTarget {
  id: string;
  email: string;
  first_name: string;
  user_id: string | null;
}

export function templateVars(site: Site, app: MessageTarget): Record<string, string> {
  return {
    firstName: app.first_name,
    brand: site.name,
    portalUrl: app.user_id ? siteLink(site, "/portal") : siteLink(site, "/portal/login"),
  };
}

/**
 * Store an outbound message in the site's database, email it as that site,
 * and record the delivery result. `authorId` is the author's account in the
 * site's project (or null), `uploaderId` whoever uploaded the attachments.
 */
export async function sendCoordinatorMessage(
  site: Site,
  db: SupabaseClient,
  app: MessageTarget,
  authorId: string | null,
  rawSubject: string,
  rawBody: string,
  attachmentIds: string[] = [],
) {
  const vars = templateVars(site, app);
  const subject = fillTemplate(rawSubject, vars).trim();
  const body = fillTemplate(rawBody, vars).trim();

  const { data: row, error } = await db
    .from("messages")
    .insert({ application_id: app.id, direction: "outbound", subject, body, author_id: authorId })
    .select("id")
    .single();
  if (error || !row) throw error ?? new Error("message insert failed");

  // Files/pictures the coordinator attached: link them and send them along.
  const files = await linkAttachments(db, {
    applicationId: app.id,
    userId: authorId,
    messageId: row.id as string,
    ids: attachmentIds,
  });
  const attachments = await signedAttachmentLinks(db, files);

  const result = await sendEmailResult({
    to: app.email,
    subject,
    react: createElement(CoordinatorMessageEmail, {
      subject,
      body,
      portalUrl: app.user_id ? siteLink(site, "/portal") : undefined,
    }),
    replyTo: site.replyTo,
    attachments,
    site,
  });
  await db
    .from("messages")
    .update({ email_status: result.ok ? "sent" : "failed", email_error: result.error ?? null })
    .eq("id", row.id);
  return { id: row.id as string, ...result };
}
