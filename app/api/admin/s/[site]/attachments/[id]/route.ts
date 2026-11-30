import { NextResponse } from "next/server";
import { z } from "zod";
import { errorJson } from "@/lib/api";
import { getUserWith } from "@/lib/auth";
import { PHOTO_BUCKET } from "@/lib/supabase/admin";
import { siteDb, siteFromParams } from "@/lib/sites";

type Ctx = { params: Promise<{ site: string; id: string }> };

/** Open a message attachment from a donor site (staff only). `?download=1` saves it. */
export async function GET(req: Request, { params }: Ctx) {
  const admin = await getUserWith("view_applications");
  if (!admin) return errorJson("Not found", 404);
  const site = await siteFromParams(params);
  const { id } = await params;
  if (!site || !z.string().uuid().safeParse(id).success) return errorJson("Not found", 404);
  const db = siteDb(site);

  const { data } = await db
    .from("message_attachments")
    .select("storage_path,file_name")
    .eq("id", id)
    .maybeSingle();
  if (!data) return errorJson("Not found", 404);
  const a = data as { storage_path: string; file_name: string };

  const download = new URL(req.url).searchParams.get("download") === "1";
  const { data: signed } = await db.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(a.storage_path, 60 * 60, download ? { download: a.file_name } : {});
  if (!signed?.signedUrl) return errorJson("Not found", 404);
  const res = NextResponse.redirect(signed.signedUrl, 302);
  res.headers.set("Cache-Control", "private, max-age=1800");
  return res;
}
