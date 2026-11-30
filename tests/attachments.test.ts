import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./fake-db";

const db = new FakeDb();
let currentUser: { id: string; email?: string } | null = null;
const emails: {
  to: string;
  subject: string;
  attachments?: { filename: string }[];
  body?: string;
}[] = [];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () =>
    Object.assign(Object.create(db), {
      auth: { getUser: async () => ({ data: { user: currentUser } }) },
      from: db.from.bind(db),
      storage: db.storage,
    }),
}));
// Donor site "commonthread" -> the same fake DB.
vi.mock("@/lib/sites", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/sites")>();
  return { ...real, siteDb: () => db, siteActorId: async () => null };
});
process.env.SITE_COMMONTHREAD_SUPABASE_URL = "http://localhost:54321";
process.env.SITE_COMMONTHREAD_SERVICE_ROLE_KEY = "service";
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db,
  PHOTO_BUCKET: "donor-photos",
}));
vi.mock("@/lib/email", () => {
  const send = async (o: {
    to: string;
    subject: string;
    attachments?: { filename: string }[];
    react: { props: { body?: string } };
  }) => {
    emails.push({
      to: o.to,
      subject: o.subject,
      attachments: o.attachments,
      body: o.react.props.body,
    });
    return { ok: true };
  };
  return { sendEmailResult: send, sendEmail: async (o: never) => (await send(o)).ok };
});

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
const { POST: attach } = await import("@/app/api/admin/s/[site]/attachments/route");
const { POST: staffSend } =
  await import("@/app/api/admin/s/[site]/applications/[id]/messages/route");

const APP = "88888888-8888-4888-8888-888888888888";
const siteCtx = { params: Promise.resolve({ site: "commonthread" }) };
let ip = 0;
const req = (url: string, body: unknown) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.9.1.${++ip}` },
    body: JSON.stringify(body),
  });

async function upload(contentType: string, fileName: string, size = 500) {
  const url = "http://x/api/admin/s/commonthread/attachments";
  const s = await attach(
    req(url, { action: "sign", contentType, size, applicationId: APP }),
    siteCtx,
  );
  if (!s.ok) return { status: s.status, id: null as string | null };
  const { path, signedUrl } = (await s.json()) as { path: string; signedUrl: string };
  expect(signedUrl).toBeTruthy();
  db.objects.set(path, { size, mimetype: contentType });
  const c = await attach(
    req(url, { action: "confirm", path, fileName, applicationId: APP }),
    siteCtx,
  );
  const j = (await c.json()) as { attachment?: { id: string } };
  return { status: c.status, id: j.attachment?.id ?? null };
}

const send = (body: unknown) =>
  staffSend(req(`http://x/api/admin/s/commonthread/applications/${APP}/messages`, body), {
    params: Promise.resolve({ site: "commonthread", id: APP }),
  });

beforeEach(() => {
  emails.length = 0;
  db.objects.clear();
  currentUser = { id: "admin-1", email: "a@x.com" };
  db.tables = {
    profiles: [
      { id: "admin-1", role: "admin" },
      { id: "viewer-1", role: "viewer" },
    ],
    applications: [
      {
        id: APP,
        user_id: "donor-1",
        eligible: true,
        donor_type: "egg",
        email: "jane@x.com",
        first_name: "Jane",
        last_name: "Doe",
        status: "full_app_pending",
        created_at: "2026-11-01",
      },
    ],
    messages: [],
    message_attachments: [],
    audit_log: [],
  };
});

describe("message attachments (staff, per donor site)", () => {
  it("staff attach files; the applicant gets them in the email", async () => {
    const a = await upload("application/pdf", "Welcome packet.pdf");
    expect(a.status).toBe(200);
    expect(String(db.tables.message_attachments![0]!.storage_path)).toMatch(
      new RegExp(`^${APP}/attachments/`),
    );
    const res = await send({
      subject: "Welcome",
      body: "Please read the attached.",
      attachmentIds: [a.id],
    });
    expect(res.status).toBe(200);
    expect(emails[0]).toMatchObject({ to: "jane@x.com" });
    expect(emails[0]!.attachments).toEqual([
      expect.objectContaining({ filename: "Welcome packet.pdf" }),
    ]);
    const msg = db.tables.messages![0]!;
    expect(db.tables.message_attachments![0]!.message_id).toBe(msg.id);
  });

  it("allows a message with only attachments", async () => {
    const a = await upload("image/png", "scan.png");
    expect((await send({ subject: "Scan", body: "", attachmentIds: [a.id] })).status).toBe(200);
    expect(db.tables.messages![0]!.body).toMatch(/attached/i);
    expect((await send({ subject: "Empty", body: "", attachmentIds: [] })).status).toBe(400);
  });

  it("refuses unsupported or oversized files", async () => {
    expect((await upload("application/zip", "a.zip")).status).toBe(400);
    expect((await upload("image/png", "big.png", 11 * 1024 * 1024)).status).toBe(400);
  });

  it("an attachment can only be sent once", async () => {
    const a = await upload("image/png", "once.png");
    await send({ subject: "One", body: "first", attachmentIds: [a.id] });
    emails.length = 0;
    await send({ subject: "Two", body: "second", attachmentIds: [a.id] });
    expect(emails[0]!.attachments ?? []).toEqual([]);
  });

  it("viewers cannot upload", async () => {
    currentUser = { id: "viewer-1", email: "v@x.com" };
    expect((await upload("image/png", "x.png")).status).toBe(404);
  });
});
