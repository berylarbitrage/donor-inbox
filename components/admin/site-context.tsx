"use client";

import { createContext, useContext } from "react";
import type { SiteInfo } from "@/config/sites";

const SiteContext = createContext<SiteInfo | null>(null);

/** Which donor site the admin pages below are working on. */
export function SiteProvider({ site, children }: { site: SiteInfo; children: React.ReactNode }) {
  return <SiteContext.Provider value={site}>{children}</SiteContext.Provider>;
}

export function useSite(): SiteInfo {
  const s = useContext(SiteContext);
  if (!s) throw new Error("useSite() outside <SiteProvider>");
  return s;
}
