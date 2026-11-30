import "server-only";
import { Resend } from "resend";
import { render } from "@react-email/components";
import type { ReactElement } from "react";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { SITE } from "@/config/site";
import { emailLabel } from "@/lib/email-label";
import type { Site } from "@/lib/sites";
import { INBOX_BRAND, withEmailBrand, type EmailBrand } from "@/lib/email-brand";

const clients = new Map<string, Resend>();
const resendFor = (key: string) => {
  let c = clients.get(key);
  if (!c) clients.set(key, (c = new Resend(key)));
  return c;
};

export interface SendResult {
  ok: boolean;
  /** Resend's error message (safe to show to admins; never contains the email body). */
  error?: string;
}

/** Like sendEmail, but returns Resend's error message for diagnostics. */
export async function sendEmailResult(opts: {
  to: string;
  subject: string;
  react: ReactElement;
  replyTo?: string;
  /** Files Resend fetches from these (signed) URLs and attaches. */
  attachments?: { filename: string; path: string }[];
  /** Send as this donor site (its name, sender address and Resend key). Omit for inbox emails. */
  site?: Site;
}): Promise<SendResult> {
  const site = opts.site;
  const key = site ? site.resendKey : env("RESEND_API_KEY");
  if (!key) {
    log.info("email skipped (no Resend API key)", { subjectLine: opts.subject, site: site?.key });
    return {
      ok: false,
      error: site
        ? `No Resend key for ${site.name} (set ${"SITE_" + site.key.toUpperCase()}_RESEND_API_KEY or RESEND_API_KEY)`
        : "RESEND_API_KEY is not set",
    };
  }
  const client = resendFor(key);
  const from = emailFrom(site);
  const brand: EmailBrand = site
    ? { name: site.name, contactEmail: site.contactEmail, color: site.color, donorFacing: true }
    : INBOX_BRAND;
  try {
    const html = await withEmailBrand(brand, () => render(opts.react));
    const text = await withEmailBrand(brand, () => render(opts.react, { plainText: true }));
    const { error } = await client.emails.send({
      from,
      to: opts.to,
      subject: labelSubject(opts.subject),
      html,
      text,
      replyTo: opts.replyTo,
      ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
      // A unique id per email stops Gmail from stacking emails that share a
      // subject (e.g. several pre-screens from the same person) into one thread.
      headers: { "X-Entity-Ref-ID": crypto.randomUUID() },
    });
    if (error) {
      log.error("resend send failed", error, { subjectLine: opts.subject, from });
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    log.error("resend send threw", err, { subjectLine: opts.subject });
    return { ok: false, error: err instanceof Error ? err.message : "Unknown error" };
  }
}

/**
 * Send an email via Resend. Without RESEND_API_KEY the send is skipped and
 * only the subject is logged (never the body — it may contain PII).
 */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  react: ReactElement;
  replyTo?: string;
  site?: Site;
}): Promise<boolean> {
  return (await sendEmailResult(opts)).ok;
}

export { emailLabel };

/** Subject with the label in front, e.g. "[PREVIEW] New egg pre-screen: …". */
export function labelSubject(subject: string): string {
  const label = emailLabel();
  return label ? `[${label}] ${subject}` : subject;
}

/**
 * "From" header: the brand (plus the label on a preview copy, e.g.
 * "Good Beginnings Club PREVIEW") and the address from EMAIL_FROM
 * ("hello@x.com" or "Any Name <hello@x.com>").
 */
export function emailFrom(site?: Site): string {
  const configured = (site ? site.emailFrom : env("EMAIL_FROM"))?.trim();
  const address = configured?.match(/<([^>]+)>/)?.[1]?.trim() ?? configured;
  const label = emailLabel();
  const name = site ? site.name : SITE.brand;
  return `${name}${label ? ` ${label}` : ""} <${address || "onboarding@resend.dev"}>`;
}

/** Domain part of the configured sender, e.g. "commonthreaddonors.com". */
export function emailFromDomain(site?: Site): string | null {
  const m = /@([^>\s]+)>?\s*$/.exec(emailFrom(site));
  return m ? m[1]!.toLowerCase() : null;
}

/**
 * Ask Resend whether the sender's domain is verified. Returns null when the
 * API key can't list domains (e.g. a "sending access" restricted key).
 */
export async function senderDomainStatus(
  site?: Site,
): Promise<{ domain: string; status: string } | null> {
  const key = site ? site.resendKey : env("RESEND_API_KEY");
  const domain = emailFromDomain(site);
  if (!key || !domain) return null;
  try {
    const { data, error } = await resendFor(key).domains.list();
    if (error || !data) return null;
    const list = (Array.isArray(data) ? data : ((data as { data?: unknown[] }).data ?? [])) as {
      name: string;
      status: string;
    }[];
    const match = list.find((d) => domain === d.name || domain.endsWith(`.${d.name}`));
    return { domain, status: match ? match.status : "not_added" };
  } catch {
    return null;
  }
}
