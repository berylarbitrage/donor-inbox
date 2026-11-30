import { errorJson } from "@/lib/api";
import { actorFor, getUserWith } from "@/lib/auth";
import { siteDb, siteFromParams } from "@/lib/sites";
import { applyFilters, parseFilters, type Filterable } from "@/lib/admin/filters";
import { EXPORT_HEADERS, EXPORT_SELECT, exportRow, type ExportRow } from "@/lib/admin/export";
import { audit } from "@/lib/admin/audit";
import { toCsv } from "@/lib/csv";
import { log } from "@/lib/log";

const MAX_ROWS = 10_000;

export async function GET(req: Request, { params }: { params: Promise<{ site: string }> }) {
  const admin = await getUserWith("export");
  if (!admin) return errorJson("Not found", 404);
  const site = await siteFromParams(params);
  if (!site) return errorJson("Not found", 404);

  const filters = parseFilters(Object.fromEntries(new URL(req.url).searchParams));
  const base = siteDb(site)
    .from("applications")
    .select(EXPORT_SELECT)
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);
  type Loose = Filterable<Loose>;
  // Cast avoids deep generic instantiation in supabase-js types.
  const query = applyFilters(base as unknown as Loose, filters) as unknown as typeof base;
  const { data, error } = await query;
  if (error) {
    log.error("export failed", error);
    return errorJson("Export failed", 500);
  }
  const rows = (data ?? []) as unknown as ExportRow[];
  await audit(site, await actorFor(site, admin.user), "export_csv", null, {
    filters: { ...filters, q: filters.q ? "[search]" : undefined },
    rows: rows.length,
  });

  const csv = toCsv(
    EXPORT_HEADERS,
    rows.map((r) => exportRow(r)),
  );
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${site.key}-applications-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
