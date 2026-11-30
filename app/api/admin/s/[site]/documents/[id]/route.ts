import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson } from "@/lib/api";
import { getUserWith } from "@/lib/auth";
import { PHOTO_BUCKET } from "@/lib/supabase/admin";
import { siteDb, siteFromParams } from "@/lib/sites";

const SIGNED_URL_TTL = 10 * 60; // 10 minutes

type Ctx = { params: Promise<{ site: string; id: string }> };

/** Opens a donor's uploaded document (staff only). `?download=1` saves it with its file name. */
export async function GET(req: Request, { params }: Ctx) {
  const admin = await getUserWith("view_applications");
  if (!admin) return errorJson("Not found", 404);
  const site = await siteFromParams(params);
  const { id } = await params;
  if (!site || !z.string().uuid().safeParse(id).success) return errorJson("Not found", 404);
  const db = siteDb(site);

  const { data: doc } = await db
    .from("documents")
    .select("storage_path,file_name")
    .eq("id", id)
    .maybeSingle();
  if (!doc) return errorJson("Not found", 404);
  const d = doc as { storage_path: string; file_name: string };

  const download = new URL(req.url).searchParams.get("download") === "1";
  const { data: signed } = await db.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(d.storage_path, SIGNED_URL_TTL, download ? { download: d.file_name } : {});
  if (!signed?.signedUrl) return errorJson("Not found", 404);

  const res = NextResponse.redirect(signed.signedUrl, 302);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
