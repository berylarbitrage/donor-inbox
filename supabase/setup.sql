-- ============================================================================
-- Donor Inbox — one-time setup for a NEW Supabase project (team sign-in only).
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run again. It is all of supabase/migrations/*.sql in order.
--
-- Afterwards: Authentication → Users → Add user (your email, Auto Confirm),
-- then run the "make me owner" statement at the very bottom.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 20261106000000_init.sql
-- ---------------------------------------------------------------------------
-- =========================================================================
-- Donor recruitment site — initial schema
-- Idempotent: safe to run again if a previous run stopped part-way.
-- =========================================================================

create extension if not exists pgcrypto;

-- ---------- Tables -------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'applicant' check (role in ('applicant','admin')),
  created_at timestamptz default now()
);

create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  user_id uuid references auth.users on delete set null,
  donor_type text not null check (donor_type in ('egg','sperm')),
  first_name text not null, last_name text not null,
  email text not null, phone text not null,
  sms_consent boolean default false,
  date_of_birth date not null, state text not null, zip text not null,
  education text, how_heard text,
  height_in int, weight_lb int, bmi numeric(4,1),
  smoker boolean, regular_cycles boolean, birth_control text,
  previous_donation boolean, within_60_min boolean, can_commit_6_months boolean,
  eligible boolean not null, fail_reasons text[] default '{}',
  referral_code text,
  status text not null default 'new' check (status in (
    'new','contacted','full_app_pending','full_app_submitted','screening',
    'active','matched','completed','rejected','withdrawn'
  )),
  updated_at timestamptz default now()
);

create index if not exists applications_email_created_idx on public.applications (lower(email), created_at desc);
create index if not exists applications_created_idx on public.applications (created_at desc);
create index if not exists applications_user_idx on public.applications (user_id);
create index if not exists applications_status_idx on public.applications (status);

create table if not exists public.full_applications (
  application_id uuid primary key references public.applications on delete cascade,
  sections jsonb not null default '{}',     -- one key per section
  completed_sections text[] default '{}',
  signed_name text, signed_at timestamptz,
  submitted_at timestamptz
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.applications on delete cascade,
  storage_path text not null, kind text check (kind in ('childhood','recent')),
  created_at timestamptz default now()
);
create index if not exists photos_application_idx on public.photos (application_id);

create table if not exists public.referrers (
  code text primary key,
  name text not null, email text not null,
  created_at timestamptz default now()
);
create index if not exists referrers_email_idx on public.referrers (lower(email));

create table if not exists public.admin_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid references public.applications on delete cascade,
  author_id uuid references auth.users on delete set null, body text not null,
  created_at timestamptz default now()
);
create index if not exists admin_notes_application_idx on public.admin_notes (application_id, created_at);

create table if not exists public.audit_log (
  id bigserial primary key,
  actor_id uuid, action text, target_id uuid, meta jsonb,
  created_at timestamptz default now()
);
create index if not exists audit_log_target_idx on public.audit_log (target_id, created_at desc);

-- ---------- Triggers -----------------------------------------------------

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists applications_updated_at on public.applications;
create trigger applications_updated_at before update on public.applications
  for each row execute function public.set_updated_at();

-- Create a profile row for every new auth user.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Helpers ------------------------------------------------------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Look up an auth user id by email. Server (service role) only.
create or replace function public.user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = auth, public as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1;
$$;
revoke all on function public.user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.user_id_by_email(text) to service_role;

-- Does the current user own this application?
create or replace function public.owns_application(p_app uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.applications where id = p_app and user_id = auth.uid());
$$;

-- ---------- Row Level Security ------------------------------------------
-- Anonymous users get no policies at all: pre-screen inserts go through the
-- server API using the service role key.

alter table public.profiles enable row level security;
alter table public.applications enable row level security;
alter table public.full_applications enable row level security;
alter table public.photos enable row level security;
alter table public.referrers enable row level security;
alter table public.admin_notes enable row level security;
alter table public.audit_log enable row level security;

-- profiles: read own; admins read/write all. Applicants cannot change their role.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_admin_write on public.profiles;
create policy profiles_admin_write on public.profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- applications: applicants read their own (writes to status/eligibility are server-only).
drop policy if exists applications_select_own on public.applications;
create policy applications_select_own on public.applications for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists applications_admin_all on public.applications;
create policy applications_admin_all on public.applications for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- full_applications: applicants read/write their own until submitted.
drop policy if exists full_apps_select on public.full_applications;
create policy full_apps_select on public.full_applications for select to authenticated
  using (public.owns_application(application_id) or public.is_admin());
drop policy if exists full_apps_insert on public.full_applications;
create policy full_apps_insert on public.full_applications for insert to authenticated
  with check (public.owns_application(application_id) or public.is_admin());
drop policy if exists full_apps_update on public.full_applications;
create policy full_apps_update on public.full_applications for update to authenticated
  using ((public.owns_application(application_id) and submitted_at is null) or public.is_admin())
  with check (public.owns_application(application_id) or public.is_admin());
drop policy if exists full_apps_admin_delete on public.full_applications;
create policy full_apps_admin_delete on public.full_applications for delete to authenticated
  using (public.is_admin());

-- photos: applicants read/insert/delete their own.
drop policy if exists photos_select on public.photos;
create policy photos_select on public.photos for select to authenticated
  using (public.owns_application(application_id) or public.is_admin());
drop policy if exists photos_insert on public.photos;
create policy photos_insert on public.photos for insert to authenticated
  with check (public.owns_application(application_id) or public.is_admin());
drop policy if exists photos_delete on public.photos;
create policy photos_delete on public.photos for delete to authenticated
  using (public.owns_application(application_id) or public.is_admin());

-- referrers, admin_notes, audit_log: admins only.
drop policy if exists referrers_admin on public.referrers;
create policy referrers_admin on public.referrers for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_notes_admin on public.admin_notes;
create policy admin_notes_admin on public.admin_notes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists audit_log_admin_select on public.audit_log;
create policy audit_log_admin_select on public.audit_log for select to authenticated
  using (public.is_admin());
drop policy if exists audit_log_admin_insert on public.audit_log;
create policy audit_log_admin_insert on public.audit_log for insert to authenticated
  with check (public.is_admin());

-- ---------- Storage ------------------------------------------------------
-- Private bucket. Object path convention: {application_id}/{uuid}.{ext}

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('donor-photos', 'donor-photos', false, 5242880, array['image/jpeg','image/png'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists donor_photos_select on storage.objects;
create policy donor_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'donor-photos' and (
      public.is_admin()
      or public.owns_application(((storage.foldername(name))[1])::uuid)
    )
  );
drop policy if exists donor_photos_insert on storage.objects;
create policy donor_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'donor-photos'
    and public.owns_application(((storage.foldername(name))[1])::uuid)
  );
drop policy if exists donor_photos_delete on storage.objects;
create policy donor_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'donor-photos' and (
      public.is_admin()
      or public.owns_application(((storage.foldername(name))[1])::uuid)
    )
  );


-- ---------------------------------------------------------------------------
-- 20261106000100_admin_stats.sql
-- ---------------------------------------------------------------------------
-- Aggregate stats for the admin dashboard. Admin-only.
create or replace function public.admin_stats(p_week_start timestamptz)
returns json
language plpgsql stable security invoker set search_path = public as $$
declare result json;
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select json_build_object(
    'total', (select count(*) from applications),
    'this_week', (select count(*) from applications where created_at >= p_week_start),
    'eligible', (select count(*) from applications where eligible),
    'by_source', coalesce((
      select json_agg(json_build_object('source', src, 'count', n) order by n desc)
      from (select coalesce(nullif(how_heard, ''), 'Not specified') as src, count(*) as n
            from applications group by 1) s
    ), '[]'::json)
  ) into result;
  return result;
end $$;

grant execute on function public.admin_stats(timestamptz) to authenticated;


-- ---------------------------------------------------------------------------
-- 20261107000000_messages.sql
-- ---------------------------------------------------------------------------
-- Coordinator <-> donor messages. Idempotent: safe to run more than once.

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications on delete cascade,
  direction text not null check (direction in ('outbound', 'inbound')),
  subject text,
  body text not null check (char_length(body) between 1 and 5000),
  author_id uuid references auth.users on delete set null,
  email_status text not null default 'not_sent' check (email_status in ('sent', 'failed', 'not_sent')),
  email_error text,
  read_at timestamptz, -- inbound: when an admin read it; outbound: when the donor read it
  created_at timestamptz not null default now()
);

create index if not exists messages_application_idx on public.messages (application_id, created_at);
create index if not exists messages_unread_inbound_idx on public.messages (application_id)
  where direction = 'inbound' and read_at is null;

alter table public.messages enable row level security;

-- Admins: everything.
drop policy if exists messages_admin_all on public.messages;
create policy messages_admin_all on public.messages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Applicants: read their own thread.
drop policy if exists messages_select_own on public.messages;
create policy messages_select_own on public.messages for select to authenticated
  using (public.owns_application(application_id));

-- Applicants: post replies (inbound only, as themselves, on their own application).
drop policy if exists messages_insert_own_reply on public.messages;
create policy messages_insert_own_reply on public.messages for insert to authenticated
  with check (
    public.owns_application(application_id)
    and direction = 'inbound'
    and author_id = auth.uid()
    and email_status = 'not_sent'
    and read_at is null
  );

grant select, insert, update, delete on public.messages to authenticated;
grant all on public.messages to service_role;


-- ---------------------------------------------------------------------------
-- 20261108000000_roles.sql
-- ---------------------------------------------------------------------------
-- More roles: coordinator / viewer (internal staff), partner / parent
-- (anonymous donor catalog). Idempotent: safe to run more than once.
--
--   admin        everything (export, delete, team management)
--   coordinator  read + work applications (status, notes, messages)
--   viewer       read-only applications
--   partner      catalog only (served by the server; no table access)
--   parent       catalog only (served by the server; no table access)

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('applicant','admin','coordinator','viewer','partner','parent'));

create or replace function public.current_role_name() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Internal staff who may read applications.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('admin','coordinator','viewer'));
$$;

-- Staff who may change applications (status, notes, messages).
create or replace function public.can_edit_applications() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('admin','coordinator'));
$$;

-- Read access for all staff (admins keep their existing "for all" policies).
drop policy if exists applications_select_own on public.applications;
create policy applications_select_own on public.applications for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists applications_staff_update on public.applications;
create policy applications_staff_update on public.applications for update to authenticated
  using (public.can_edit_applications()) with check (public.can_edit_applications());

drop policy if exists full_apps_select on public.full_applications;
create policy full_apps_select on public.full_applications for select to authenticated
  using (public.owns_application(application_id) or public.is_staff());

drop policy if exists photos_select on public.photos;
create policy photos_select on public.photos for select to authenticated
  using (public.owns_application(application_id) or public.is_staff());

drop policy if exists referrers_staff_select on public.referrers;
create policy referrers_staff_select on public.referrers for select to authenticated
  using (public.is_staff());

drop policy if exists admin_notes_staff_select on public.admin_notes;
create policy admin_notes_staff_select on public.admin_notes for select to authenticated
  using (public.is_staff());
drop policy if exists admin_notes_staff_insert on public.admin_notes;
create policy admin_notes_staff_insert on public.admin_notes for insert to authenticated
  with check (public.can_edit_applications() and author_id = auth.uid());

drop policy if exists audit_log_staff_select on public.audit_log;
create policy audit_log_staff_select on public.audit_log for select to authenticated
  using (public.is_staff());

drop policy if exists messages_staff_select on public.messages;
create policy messages_staff_select on public.messages for select to authenticated
  using (public.is_staff());
drop policy if exists messages_staff_insert on public.messages;
create policy messages_staff_insert on public.messages for insert to authenticated
  with check (public.can_edit_applications() and direction = 'outbound' and author_id = auth.uid());
drop policy if exists messages_staff_update on public.messages;
create policy messages_staff_update on public.messages for update to authenticated
  using (public.can_edit_applications()) with check (public.can_edit_applications());

drop policy if exists donor_photos_staff_select on storage.objects;
create policy donor_photos_staff_select on storage.objects for select to authenticated
  using (bucket_id = 'donor-photos' and public.is_staff());

-- Dashboard stats: all staff.
create or replace function public.admin_stats(p_week_start timestamptz)
returns json
language plpgsql stable security invoker set search_path = public as $$
declare result json;
begin
  if not public.is_staff() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select json_build_object(
    'total', (select count(*) from applications),
    'this_week', (select count(*) from applications where created_at >= p_week_start),
    'eligible', (select count(*) from applications where eligible),
    'by_source', coalesce((
      select json_agg(json_build_object('source', src, 'count', n) order by n desc)
      from (select coalesce(nullif(how_heard, ''), 'Not specified') as src, count(*) as n
            from applications group by 1) s
    ), '[]'::json)
  ) into result;
  return result;
end $$;

grant execute on function public.is_staff() to authenticated;
grant execute on function public.can_edit_applications() to authenticated;
grant execute on function public.current_role_name() to authenticated;


-- ---------------------------------------------------------------------------
-- 20261109000000_owner.sql
-- ---------------------------------------------------------------------------
-- Super admin ("owner"): exactly one, set only via SQL, can't be changed
-- from the website. Owner = admin + may grant/revoke the admin role.
-- Idempotent: safe to run more than once.
--
-- Make yourself the owner (run once, with your own email):
--   update public.profiles set role = 'owner'
--   where id = (select id from auth.users where email = 'you@example.com');

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('applicant','owner','admin','coordinator','viewer','partner','parent'));

-- At most one owner.
create unique index if not exists profiles_single_owner on public.profiles ((true))
  where role = 'owner';

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner');
$$;

-- The owner counts as an admin everywhere existing policies use is_admin().
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('owner','admin'));
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('owner','admin','coordinator','viewer'));
$$;

create or replace function public.can_edit_applications() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                 where id = auth.uid() and role in ('owner','admin','coordinator'));
$$;

-- Roles can no longer be changed with a user's own session (not even an
-- admin's). The website changes them only through the server, which
-- enforces: nobody touches the owner; only the owner grants/revokes admin.
drop policy if exists profiles_admin_write on public.profiles;
drop policy if exists profiles_owner_write on public.profiles;
create policy profiles_owner_write on public.profiles for all to authenticated
  using (public.is_owner()) with check (public.is_owner() and role <> 'owner');

grant execute on function public.is_owner() to authenticated;


-- ---------------------------------------------------------------------------
-- 20261110000000_international_followups.sql
-- ---------------------------------------------------------------------------
-- International applicants + pre-screen follow-up answers.
-- Idempotent: safe to run again.

alter table public.applications add column if not exists country text not null default 'United States';
alter table public.applications add column if not exists region text;      -- state / province (non-US)
alter table public.applications add column if not exists city text;
alter table public.applications add column if not exists postal_code text;
-- Follow-up answers to Yes/No pre-screen questions (e.g. previous donations).
alter table public.applications add column if not exists prescreen_details jsonb not null default '{}';

-- State / ZIP are only collected for U.S. applicants now.
alter table public.applications alter column state drop not null;
alter table public.applications alter column zip drop not null;

create index if not exists applications_country_idx on public.applications (country);


-- ---------------------------------------------------------------------------
-- 20261119000000_videos.sql
-- ---------------------------------------------------------------------------
-- Optional self-introduction video in the pre-screen (one per applicant).
-- Idempotent: safe to run again. Run AFTER 20261106000000_init.sql.

-- Allow short videos in the private bucket (50 MB per file).
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['image/jpeg','image/png','video/mp4','video/quicktime','video/webm']
where id = 'donor-photos';

-- Videos are stored in public.photos with kind = 'video'.
alter table public.photos drop constraint if exists photos_kind_check;
alter table public.photos add constraint photos_kind_check
  check (kind in ('childhood','recent','video'));


-- ---------------------------------------------------------------------------
-- 20261120000000_account_setup.sql
-- ---------------------------------------------------------------------------
-- One-time "create your password" links, used when staff move an applicant to
-- the next step and when admins invite team members.
-- Only a sha256 hash of each link's secret is stored. Idempotent.

create table if not exists public.account_setup_tokens (
  token_hash text primary key,
  user_id uuid not null references auth.users on delete cascade,
  purpose text not null check (purpose in ('applicant', 'team')),
  next_path text not null default '/portal',
  application_id uuid references public.applications on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists account_setup_tokens_user_idx on public.account_setup_tokens (user_id);

-- No policies: only the server (service role) can read or write these.
alter table public.account_setup_tokens enable row level security;


-- ---------------------------------------------------------------------------
-- 20261121000000_audio.sql
-- ---------------------------------------------------------------------------
-- Optional voice recording in the full application (one per applicant), next
-- to the optional video. Idempotent: safe to run again.
-- Run AFTER 20261119000000_videos.sql.

update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array[
      'image/jpeg','image/png',
      'video/mp4','video/quicktime','video/webm',
      'audio/mpeg','audio/mp4','audio/x-m4a','audio/aac',
      'audio/wav','audio/x-wav','audio/webm','audio/ogg'
    ]
where id = 'donor-photos';

alter table public.photos drop constraint if exists photos_kind_check;
alter table public.photos add constraint photos_kind_check
  check (kind in ('childhood','recent','video','audio'));


-- ---------------------------------------------------------------------------
-- 20261122000000_documents.sql
-- ---------------------------------------------------------------------------
-- Optional supporting documents in the full application (degree, medical and
-- genetic reports, etc.). Applicants can add them before or after submitting.
-- Idempotent: safe to run again. Run AFTER 20261121000000_audio.sql.

-- Allow PDFs in the private bucket (files live under <application id>/docs/).
update storage.buckets
set allowed_mime_types = array[
      'image/jpeg','image/png','application/pdf',
      'video/mp4','video/quicktime','video/webm',
      'audio/mpeg','audio/mp4','audio/x-m4a','audio/aac',
      'audio/wav','audio/x-wav','audio/webm','audio/ogg'
    ]
where id = 'donor-photos';

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  doc_type text not null,
  file_name text not null check (char_length(file_name) <= 200),
  storage_path text not null unique,
  content_type text not null,
  size_bytes integer not null,
  created_at timestamptz not null default now()
);
create index if not exists documents_application_idx on public.documents(application_id);

alter table public.documents enable row level security;

-- Applicants see/add/remove their own; staff can see all; admins can remove.
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (public.owns_application(application_id) or public.is_staff());
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated
  with check (public.owns_application(application_id));
drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents for delete to authenticated
  using (public.owns_application(application_id) or public.is_admin());


-- ---------------------------------------------------------------------------
-- 20261123000000_message_attachments.sql
-- ---------------------------------------------------------------------------
-- Attachments (files and pictures) on portal/admin messages.
-- Idempotent: safe to run again. Run AFTER 20261122000000_documents.sql.

-- Allow common picture and document types in the private bucket
-- (files live under <application id>/attachments/).
update storage.buckets
set allowed_mime_types = array[
      'image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif',
      'application/pdf','application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'video/mp4','video/quicktime','video/webm',
      'audio/mpeg','audio/mp4','audio/x-m4a','audio/aac',
      'audio/wav','audio/x-wav','audio/webm','audio/ogg'
    ]
where id = 'donor-photos';

create table if not exists public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  -- null while the message is still being written (uploaded, not sent yet)
  message_id uuid references public.messages(id) on delete cascade,
  uploaded_by uuid references auth.users(id) on delete set null,
  file_name text not null check (char_length(file_name) <= 200),
  storage_path text not null unique,
  content_type text not null,
  size_bytes integer not null,
  created_at timestamptz not null default now()
);
create index if not exists message_attachments_message_idx on public.message_attachments(message_id);
create index if not exists message_attachments_application_idx
  on public.message_attachments(application_id);

alter table public.message_attachments enable row level security;

-- Read: the applicant sees attachments on their own sent messages; staff see all.
-- Writes happen only on the server (service role), after checking permissions.
drop policy if exists message_attachments_select on public.message_attachments;
create policy message_attachments_select on public.message_attachments for select to authenticated
  using (
    (message_id is not null and public.owns_application(application_id))
    or public.is_staff()
  );


-- ---------------------------------------------------------------------------
-- 20261124000000_email_codes.sql
-- ---------------------------------------------------------------------------
-- One-time email verification codes (6 digits) for public forms: referral
-- sign-up, applications and the contact form. Only codes' hashes are stored.
-- Idempotent: safe to run again. Run AFTER 20261123000000_message_attachments.sql.

create table if not exists public.email_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('refer', 'apply', 'contact')),
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_codes_lookup_idx on public.email_codes (email, purpose, created_at desc);

-- Server only (service role): no policies, so nobody else can read or write.
alter table public.email_codes enable row level security;


-- ---------------------------------------------------------------------------
-- 20261125000000_translations.sql
-- ---------------------------------------------------------------------------
-- Cache for the website's AI translations (Language menu). One row per
-- English text and language, so each text is translated only once.
-- Idempotent: safe to run again. Run AFTER 20261124000000_email_codes.sql.

create table if not exists public.translations (
  lang text not null,
  source_hash text not null,
  source text not null,
  translated text not null,
  created_at timestamptz not null default now(),
  primary key (lang, source_hash)
);
create index if not exists translations_created_idx on public.translations (created_at);

-- Server only (service role): no policies.
alter table public.translations enable row level security;


-- ---------------------------------------------------------------------------
-- 20261126000000_reply_tracking.sql
-- ---------------------------------------------------------------------------
-- "Waiting for your reply": an applicant's message stays flagged until staff
-- reply, or mark it "No reply needed" (this column).
-- Idempotent: safe to run again. Run AFTER 20261125000000_translations.sql.

alter table public.messages add column if not exists no_reply_needed_at timestamptz;
create index if not exists messages_awaiting_idx on public.messages (application_id, created_at desc);


-- ---------------------------------------------------------------------------
-- 20261127000000_reminders.sql
-- ---------------------------------------------------------------------------
-- Automatic reminders: applicants who haven't created their password or
-- finished the full application get a few friendly nudges (logged here so
-- nobody is emailed twice for the same nudge). Idempotent: safe to run again.
-- Run AFTER 20261126000000_reply_tracking.sql.

-- When the applicant last saved anything in the full application.
alter table public.full_applications add column if not exists updated_at timestamptz;
update public.full_applications set updated_at = coalesce(updated_at, submitted_at, now())
  where updated_at is null;
alter table public.full_applications alter column updated_at set default now();

create or replace function public.touch_full_application() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists full_applications_touch on public.full_applications;
create trigger full_applications_touch before update on public.full_applications
  for each row execute function public.touch_full_application();

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  kind text not null check (kind in ('register', 'finish')),
  sent_at timestamptz not null default now()
);
create index if not exists reminders_application_idx on public.reminders (application_id, kind);

-- Server only (service role): no policies.
alter table public.reminders enable row level security;


-- ============================================================================
-- Make yourself the owner (super admin). First create your user under
-- Authentication → Users → Add user, then replace the email and run this
-- statement on its own (select it, then Run).
-- ============================================================================
-- update public.profiles set role = 'owner'
-- where id = (select id from auth.users where email = 'you@example.com');
