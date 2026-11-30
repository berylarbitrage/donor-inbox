"use client";

import { useSite } from "@/components/admin/site-context";
import { siteApi } from "@/config/sites";
import { useEffect } from "react";

/** Marks the applicant's replies as read once an admin opens the thread. */
export function MarkRepliesRead({ id, unread }: { id: string; unread: number }) {
  const site = useSite();
  useEffect(() => {
    if (!unread) return;
    void fetch(siteApi(site.key, `/applications/${id}/messages`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markRead: true }),
    });
  }, [id, unread, site.key]);
  return null;
}
