import type { Metadata } from "next";
import { CheckCircle2, CircleAlert, CircleX } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { allSites, siteDb, type Site } from "@/lib/sites";
import { envPrefix } from "@/config/sites";
import { checkSecretKey } from "@/lib/supabase-key";
import { emailFrom, senderDomainStatus } from "@/lib/email";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Sites" };
export const dynamic = "force-dynamic";

type Level = "ok" | "warn" | "fail";
interface Check {
  label: string;
  level: Level;
  detail: string;
}

async function checkSite(site: Site): Promise<Check[]> {
  const p = envPrefix(site.key);
  const checks: Check[] = [];
  if (!site.supabaseUrl)
    checks.push({ label: "Database URL", level: "fail", detail: `Set ${p}SUPABASE_URL.` });
  const key = checkSecretKey(site.serviceKey ?? undefined, undefined, site.supabaseUrl);
  checks.push({
    label: "Database secret key",
    level: site.serviceKey ? key.status : "fail",
    detail: site.serviceKey ? key.detail : `Set ${p}SERVICE_ROLE_KEY.`,
  });

  if (site.connected) {
    try {
      const db = siteDb(site);
      const [apps, msgs] = await Promise.all([
        db.from("applications").select("id", { count: "exact", head: true }),
        db.from("messages").select("id", { count: "exact", head: true }),
      ]);
      if (apps.error) throw apps.error;
      checks.push({
        label: "Database connection",
        level: msgs.error ? "warn" : "ok",
        detail: msgs.error
          ? `Connected (${apps.count ?? 0} applications), but the messages table is missing — run the site's migrations.`
          : `Connected · ${apps.count ?? 0} applications · ${msgs.count ?? 0} messages.`,
      });
    } catch (err) {
      checks.push({
        label: "Database connection",
        level: "fail",
        detail: `Could not read the database: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  if (!site.resendKey) {
    checks.push({
      label: "Email (Resend)",
      level: "fail",
      detail: `No key — messages are saved but not emailed. Set ${p}RESEND_API_KEY (or RESEND_API_KEY).`,
    });
  } else {
    const from = emailFrom(site);
    const dom = await senderDomainStatus(site);
    checks.push({
      label: "Email (Resend)",
      level: !site.emailFrom ? "warn" : dom && dom.status !== "verified" ? "warn" : "ok",
      detail: !site.emailFrom
        ? `Sender is Resend's test address. Set ${p}EMAIL_FROM to e.g. hello@${site.domain} (verified in Resend).`
        : dom
          ? `Sends as ${from} · domain ${dom.domain}: ${dom.status}.`
          : `Sends as ${from}.`,
    });
  }
  checks.push({
    label: "Replies go to",
    level: "ok",
    detail: `${site.replyTo} (change with ${p}REPLY_TO).`,
  });
  return checks;
}

const ICON = {
  ok: <CheckCircle2 className="size-4 shrink-0 text-green-700" aria-hidden />,
  warn: <CircleAlert className="size-4 shrink-0 text-amber-600" aria-hidden />,
  fail: <CircleX className="text-destructive size-4 shrink-0" aria-hidden />,
};

/** Connection status of every donor site, and which settings are missing. */
export default async function SitesPage() {
  await requireStaff();
  const sites = allSites();
  const results = await Promise.all(sites.map(async (s) => ({ s, checks: await checkSite(s) })));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Sites</h1>
        <p className="text-muted mt-1 max-w-3xl text-sm">
          Each donor website keeps its own database. The inbox connects to each one with that
          site&apos;s Supabase URL and secret key, set as environment variables on the inbox
          deployment (Vercel → Settings → Environment Variables), then redeploy. Nothing on the
          donor websites needs to change.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {results.map(({ s, checks }) => (
          <Card key={s.key} className="border-l-4" style={{ borderLeftColor: s.color }}>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-sans text-lg font-semibold" style={{ color: s.color }}>
                {s.name}
              </h2>
              <a href={s.url} target="_blank" rel="noreferrer" className="text-muted text-sm">
                {s.domain}
              </a>
            </div>
            <ul className="space-y-2 text-sm">
              {checks.map((c) => (
                <li key={c.label} className="flex gap-2">
                  {ICON[c.level]}
                  <span>
                    <strong>{c.label}:</strong> {c.detail}
                  </span>
                </li>
              ))}
            </ul>
            <details className="mt-4 text-xs">
              <summary className="text-primary cursor-pointer">Environment variables</summary>
              <pre className="bg-muted-bg mt-2 overflow-x-auto rounded-lg p-3">
                {[
                  `${envPrefix(s.key)}SUPABASE_URL=https://xxxx.supabase.co`,
                  `${envPrefix(s.key)}SERVICE_ROLE_KEY=sb_secret_…`,
                  `${envPrefix(s.key)}EMAIL_FROM=hello@${s.domain}`,
                  `${envPrefix(s.key)}RESEND_API_KEY=re_…   # optional`,
                  `${envPrefix(s.key)}REPLY_TO=${s.contactEmail}   # optional`,
                ].join("\n")}
              </pre>
            </details>
          </Card>
        ))}
      </div>
    </div>
  );
}
