import Link from "next/link";
import { AlertTriangle, ClipboardList, Mail, MessageCircle, UserPlus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { allSites, forEachSite, siteInfo } from "@/lib/sites";
import { sitePath } from "@/config/sites";
import { awaitingReply, waitingFor } from "@/lib/admin/awaiting";
import { STATUS_LABELS, type Status } from "@/lib/admin/constants";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SiteBadge } from "@/components/admin/site-badge";

export const dynamic = "force-dynamic";

const LATEST_PER_SITE = 15;

interface Latest {
  id: string;
  created_at: string;
  first_name: string;
  last_name: string;
  donor_type: string;
  eligible: boolean;
  status: string;
}

interface Inbound {
  id: string;
  application_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

function startOfWeekUtc(now = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // Monday
  return d;
}

const fmt = (d: string) =>
  new Date(d).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

/**
 * All donor websites in one place: what's new, who is waiting for a reply,
 * and the latest applications and messages across every site.
 */
export default async function InboxOverviewPage() {
  await requireStaff();
  const weekStart = startOfWeekUtc().toISOString();

  const results = await forEachSite(async (site, db) => {
    const head = { count: "exact" as const, head: true };
    const [week, fresh, review, awaiting, latest, inbound] = await Promise.all([
      db.from("applications").select("id", head).gte("created_at", weekStart),
      db.from("applications").select("id", head).eq("status", "new"),
      db.from("applications").select("id", head).eq("status", "full_app_submitted"),
      awaitingReply(db),
      db
        .from("applications")
        .select("id,created_at,first_name,last_name,donor_type,eligible,status")
        .order("created_at", { ascending: false })
        .limit(LATEST_PER_SITE),
      db
        .from("messages")
        .select("id,application_id,body,created_at,read_at")
        .eq("direction", "inbound")
        .order("created_at", { ascending: false })
        .limit(LATEST_PER_SITE),
    ]);
    if (latest.error) throw latest.error;

    // Names for the people waiting / writing.
    const ids = [
      ...new Set([
        ...awaiting.keys(),
        ...((inbound.data ?? []) as Inbound[]).map((m) => m.application_id),
      ]),
    ];
    const { data: people } = ids.length
      ? await db.from("applications").select("id,first_name,last_name").in("id", ids)
      : { data: [] };
    const names = new Map(
      ((people ?? []) as { id: string; first_name: string; last_name: string }[]).map((p) => [
        p.id,
        `${p.first_name} ${p.last_name}`,
      ]),
    );
    return {
      week: week.count ?? 0,
      fresh: fresh.count ?? 0,
      review: review.count ?? 0,
      awaiting,
      latest: (latest.data ?? []) as Latest[],
      inbound: (inbound.data ?? []) as Inbound[],
      names,
    };
  });

  const ok = results.filter((r) => r.value);
  const failed = results.filter((r) => r.error);
  const notConnected = allSites().filter((s) => !s.connected);
  const now = new Date();

  const waiting = ok
    .flatMap(({ site, value }) =>
      [...value!.awaiting].map(([id, a]) => ({
        site: siteInfo(site),
        id,
        name: value!.names.get(id) ?? "Applicant",
        ...a,
      })),
    )
    .sort((a, b) => a.since.localeCompare(b.since)); // longest wait first

  const latest = ok
    .flatMap(({ site, value }) => value!.latest.map((r) => ({ site: siteInfo(site), r })))
    .sort((a, b) => b.r.created_at.localeCompare(a.r.created_at))
    .slice(0, 30);

  const inbound = ok
    .flatMap(({ site, value }) =>
      value!.inbound.map((m) => ({
        site: siteInfo(site),
        m,
        name: value!.names.get(m.application_id) ?? "Applicant",
      })),
    )
    .sort((a, b) => b.m.created_at.localeCompare(a.m.created_at))
    .slice(0, 20);

  const totals = ok.reduce(
    (t, { value }) => ({
      week: t.week + value!.week,
      fresh: t.fresh + value!.fresh,
      review: t.review + value!.review,
    }),
    { week: 0, fresh: 0, review: 0 },
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold">Inbox — all sites</h1>
        <p className="text-muted mt-1 text-sm">
          Everything the donor websites receive, in one place. Open a site to work its applications.
        </p>
      </div>

      {(failed.length > 0 || notConnected.length > 0) && (
        <div className="border-accent/40 bg-accent-soft space-y-1 rounded-2xl border p-4 text-sm">
          {failed.map(({ site, error }) => (
            <p key={site.key} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                <strong>{site.name}</strong>: could not load ({error}).{" "}
                <Link href="/admin/sites" className="underline">
                  Check connection
                </Link>
              </span>
            </p>
          ))}
          {notConnected.length > 0 && (
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Not connected yet: {notConnected.map((s) => s.name).join(", ")}.{" "}
                <Link href="/admin/sites" className="underline">
                  How to connect
                </Link>
              </span>
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-muted flex items-center gap-2 text-sm">
            <MessageCircle className="size-4" aria-hidden /> Waiting for a reply
          </p>
          <p className="mt-1 text-3xl font-semibold">{waiting.length}</p>
        </Card>
        <Card>
          <p className="text-muted flex items-center gap-2 text-sm">
            <UserPlus className="size-4" aria-hidden /> New applications (not yet handled)
          </p>
          <p className="mt-1 text-3xl font-semibold">{totals.fresh}</p>
          <p className="text-muted text-xs">{totals.week} received this week</p>
        </Card>
        <Card>
          <p className="text-muted flex items-center gap-2 text-sm">
            <ClipboardList className="size-4" aria-hidden /> Full applications to review
          </p>
          <p className="mt-1 text-3xl font-semibold">{totals.review}</p>
        </Card>
      </div>

      <section aria-label="Sites">
        <h2 className="mb-3 text-lg font-semibold">By site</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ok.map(({ site, value }) => (
            <Link
              key={site.key}
              href={sitePath(site.key)}
              className="border-border bg-card block rounded-2xl border border-l-4 p-4 transition hover:-translate-y-0.5 hover:shadow-md"
              style={{ borderLeftColor: site.color }}
            >
              <p className="font-semibold" style={{ color: site.color }}>
                {site.name}
              </p>
              <p className="text-muted text-xs">{site.domain}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {value!.awaiting.size > 0 && (
                  <Badge tone="warn">💬 {value!.awaiting.size} waiting</Badge>
                )}
                <Badge>{value!.fresh} new</Badge>
                {value!.review > 0 && <Badge tone="warn">📋 {value!.review} to review</Badge>}
                <Badge>{value!.week} this week</Badge>
              </div>
            </Link>
          ))}
          {ok.length === 0 && (
            <p className="text-muted text-sm">
              No site is connected yet.{" "}
              <Link href="/admin/sites" className="text-primary underline">
                Connect a site
              </Link>
              .
            </p>
          )}
        </div>
      </section>

      {waiting.length > 0 && (
        <section
          aria-label="Waiting for your reply"
          className="border-accent/40 bg-accent-soft rounded-2xl border p-5"
        >
          <p className="font-semibold">
            💬 {waiting.length} applicant{waiting.length === 1 ? " is" : "s are"} waiting for a
            reply
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {waiting.map((w) => (
              <li key={`${w.site.key}:${w.id}`}>
                <Link
                  href={sitePath(w.site.key, `/applications/${w.id}#messages`)}
                  className="bg-card border-border hover:border-primary inline-flex flex-wrap items-center gap-2 rounded-full border px-3 py-1.5 text-sm"
                >
                  <SiteBadge site={w.site} />
                  <span className="font-semibold">{w.name}</span>
                  <span className="text-muted">
                    {w.count} message{w.count === 1 ? "" : "s"} · waiting {waitingFor(w.since, now)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-sans text-lg font-semibold">
            <Mail className="size-5" aria-hidden /> Latest messages from applicants
          </h2>
          <ul className="divide-border divide-y">
            {inbound.map(({ site, m, name }) => (
              <li key={`${site.key}:${m.id}`}>
                <Link
                  href={sitePath(site.key, `/applications/${m.application_id}#messages`)}
                  className="hover:bg-muted-bg -mx-2 block rounded-lg px-2 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <SiteBadge site={site} />
                    <span className="font-semibold">{name}</span>
                    {!m.read_at && <Badge tone="warn">new</Badge>}
                    <span className="text-muted ml-auto text-xs">{fmt(m.created_at)}</span>
                  </div>
                  <p className="text-muted mt-1 line-clamp-2 text-sm">{m.body}</p>
                </Link>
              </li>
            ))}
            {inbound.length === 0 && <li className="text-muted py-6 text-sm">No messages yet.</li>}
          </ul>
        </Card>

        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-sans text-lg font-semibold">
            <UserPlus className="size-5" aria-hidden /> Latest applications
          </h2>
          <ul className="divide-border divide-y">
            {latest.map(({ site, r }) => (
              <li key={`${site.key}:${r.id}`}>
                <Link
                  href={sitePath(site.key, `/applications/${r.id}`)}
                  className="hover:bg-muted-bg -mx-2 flex flex-wrap items-center gap-2 rounded-lg px-2 py-2.5 text-sm"
                >
                  <SiteBadge site={site} />
                  <span className="font-semibold">
                    {r.first_name} {r.last_name}
                  </span>
                  <span className="text-muted capitalize">{r.donor_type}</span>
                  {r.eligible ? (
                    <Badge tone="success">Pre-qualified</Badge>
                  ) : (
                    <Badge tone="danger">Not pre-qualified</Badge>
                  )}
                  <Badge>{STATUS_LABELS[r.status as Status] ?? r.status}</Badge>
                  <span className="text-muted ml-auto text-xs">{fmt(r.created_at)}</span>
                </Link>
              </li>
            ))}
            {latest.length === 0 && (
              <li className="text-muted py-6 text-sm">No applications yet.</li>
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}
