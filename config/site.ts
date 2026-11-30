import { normalizeUrl } from "@/lib/url";

/** Branding of the inbox itself (sign-in page, team invitation emails). */
export const SITE = {
  brand: "Donor Inbox",
  contactEmail: "",
  tagline: "Internal inbox for all donor websites",
} as const;

/** Absolute URL of the inbox (NEXT_PUBLIC_SITE_URL), used in sign-in / invitation links. */
export function siteUrl(path = ""): string {
  const base = normalizeUrl(process.env.NEXT_PUBLIC_SITE_URL) ?? "http://localhost:3000";
  return `${base}${path}`;
}
