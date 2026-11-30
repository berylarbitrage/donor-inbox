import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { requireSite, siteInfo } from "@/lib/sites";
import { sitePath } from "@/config/sites";
import { SiteProvider } from "@/components/admin/site-context";

/** Everything under /admin/s/<site> works on that donor site's database. */
export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ site: string }>;
}) {
  await requireStaff();
  const site = requireSite((await params).site);
  return (
    <SiteProvider site={siteInfo(site)}>
      <div
        className="mb-6 flex flex-wrap items-center justify-between gap-3 border-l-4 pl-3"
        style={{ borderColor: site.color }}
      >
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-xl font-bold" style={{ color: site.color }}>
            {site.name}
          </h2>
          <nav className="flex gap-4 text-sm">
            <Link href={sitePath(site.key)} className="hover:underline">
              Applications
            </Link>
            <Link href={sitePath(site.key, "/referrals")} className="hover:underline">
              Referrals
            </Link>
          </nav>
        </div>
        <a
          href={site.url}
          target="_blank"
          rel="noreferrer"
          className="text-muted inline-flex items-center gap-1 text-sm hover:underline"
        >
          {site.domain} <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>
      {children}
    </SiteProvider>
  );
}
