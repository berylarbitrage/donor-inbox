import type { Metadata } from "next";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { can, ROLE_LABELS } from "@/lib/roles";
import { SITE } from "@/config/site";
import { sitePath } from "@/config/sites";
import { connectedSites } from "@/lib/sites";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, role } = await requireStaff(); // everyone else gets 404
  const sites = connectedSites();
  return (
    <div className="bg-background min-h-dvh">
      <header className="border-border bg-card border-b">
        <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Link href="/admin" className="text-primary flex items-center gap-2 text-lg font-bold">
              <Inbox className="size-5" aria-hidden /> {SITE.brand}
            </Link>
            <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <Link href="/admin" className="font-semibold hover:underline">
                All sites
              </Link>
              {sites.map((s) => (
                <Link
                  key={s.key}
                  href={sitePath(s.key)}
                  className="inline-flex items-center gap-1.5 hover:underline"
                >
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.name}
                </Link>
              ))}
              <Link href="/admin/sites" className="hover:underline">
                Sites
              </Link>
              {can(role, "manage_team") && (
                <Link href="/admin/team" className="hover:underline">
                  Team
                </Link>
              )}
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-muted hidden sm:inline">{user.email}</span>
            <Badge>{ROLE_LABELS[role]}</Badge>
            <form action="/api/auth/signout?to=admin" method="post">
              <button className="underline">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
    </div>
  );
}
