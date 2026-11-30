import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { SITE } from "@/config/site";

/** Brand shown in an email's header/footer: the donor site it is sent for, or the inbox. */
export interface EmailBrand {
  name: string;
  contactEmail: string;
  color: string;
  /** false for internal inbox emails (no donor disclaimer). */
  donorFacing: boolean;
}

export const INBOX_BRAND: EmailBrand = {
  name: SITE.brand,
  contactEmail: "",
  color: "#3b4a6b",
  donorFacing: false,
};

const store = new AsyncLocalStorage<EmailBrand>();

/** Render an email with this brand (EmailLayout reads it). */
export function withEmailBrand<T>(brand: EmailBrand, fn: () => Promise<T>): Promise<T> {
  return store.run(brand, fn);
}

export function currentEmailBrand(): EmailBrand {
  return store.getStore() ?? INBOX_BRAND;
}
