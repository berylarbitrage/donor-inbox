import { z } from "zod";
import { checkRateLimit, errorJson, json, parseBody } from "@/lib/api";
import { actorFor, getUserWith } from "@/lib/auth";
import {
  ATTACHMENT_FILE_RE,
  ATTACHMENT_LIMITS,
  ATTACHMENT_TYPE_ERROR,
  attachmentExt,
  isAllowedAttachment,
} from "@/lib/attachments";
import { cleanFileName } from "@/lib/documents";
import { PHOTO_BUCKET } from "@/lib/supabase/admin";
import { siteDb, siteFromParams } from "@/lib/sites";
import { log } from "@/lib/log";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("sign"),
    applicationId: z.string().uuid(),
    contentType: z.string().max(120),
    size: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("confirm"),
    applicationId: z.string().uuid(),
    path: z.string().max(200),
    fileName: z.string().trim().min(1).max(300),
  }),
]);

/**
 * Staff upload a file or picture for a message (before it is sent), into the
 * donor site's private bucket (<application>/attachments/…):
 *   1. sign    -> checks type/size, returns a one-time signed upload URL
 *   2. browser PUTs the file to that URL
 *   3. confirm -> verifies the file and returns its id; the id is sent with
 *      the message, which links it (see lib/messages/attachments.ts).
 */
export async function POST(req: Request, { params }: { params: Promise<{ site: string }> }) {
  const limited = checkRateLimit(req, "portal-upload", 60);
  if (limited) return limited;
  const admin = await getUserWith("edit_applications");
  if (!admin) return errorJson("Not found", 404);
  const site = await siteFromParams(params);
  if (!site) return errorJson("Not found", 404);
  const body = await parseBody(req, bodySchema);
  if (!body.ok) return body.res;
  const b = body.data;
  const db = siteDb(site);

  const { data: app } = await db
    .from("applications")
    .select("id")
    .eq("id", b.applicationId)
    .maybeSingle();
  if (!app) return errorJson("Not found", 404);
  const appId = b.applicationId;

  if (b.action === "sign") {
    if (!isAllowedAttachment(b.contentType) || b.size > ATTACHMENT_LIMITS.maxBytes)
      return errorJson(ATTACHMENT_TYPE_ERROR, 400);
    const path = `${appId}/attachments/${crypto.randomUUID()}.${attachmentExt(b.contentType)}`;
    const { data, error } = await db.storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      log.error("attachments: signed upload url failed", error, { site: site.key });
      return errorJson("Could not start upload", 500);
    }
    return json({ path: data.path, signedUrl: data.signedUrl });
  }

  const [folder, sub, file, ...rest] = b.path.split("/");
  if (
    folder !== appId ||
    sub !== "attachments" ||
    !file ||
    rest.length ||
    !ATTACHMENT_FILE_RE.test(file)
  )
    return errorJson("Invalid path", 400);
  const bucket = db.storage.from(PHOTO_BUCKET);
  const { data: objs } = await bucket.list(`${appId}/attachments`, { search: file });
  const obj = objs?.find((o) => o.name === file);
  const meta = obj?.metadata as { size?: number; mimetype?: string } | undefined;
  if (!obj || !meta) return errorJson("Upload not found", 400);
  if ((meta.size ?? 0) > ATTACHMENT_LIMITS.maxBytes || !isAllowedAttachment(meta.mimetype ?? "")) {
    await bucket.remove([b.path]);
    return errorJson(ATTACHMENT_TYPE_ERROR, 400);
  }
  const actor = await actorFor(site, admin.user);
  const fileName = cleanFileName(b.fileName);
  const { data: row, error } = await db
    .from("message_attachments")
    .insert({
      application_id: appId,
      uploaded_by: actor.siteUserId,
      file_name: fileName,
      storage_path: b.path,
      content_type: meta.mimetype,
      size_bytes: meta.size ?? 0,
    })
    .select("id")
    .single();
  if (error || !row) {
    log.error("attachments: insert failed", error, { site: site.key });
    await bucket.remove([b.path]);
    return errorJson("Could not save the attachment. Please try again later.", 500);
  }
  return json({
    ok: true,
    attachment: {
      id: row.id,
      fileName,
      contentType: meta.mimetype,
      sizeBytes: meta.size ?? 0,
    },
  });
}
