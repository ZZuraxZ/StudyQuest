-- Foundation for the owner-curated catalogue. Personal courses arrive after AI.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.catalog_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table private.catalog_admins enable row level security;
revoke all on private.catalog_admins from public, anon, authenticated;

create function public.is_catalog_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from private.catalog_admins where user_id = (select auth.uid())); $$;
revoke all on function public.is_catalog_admin() from public, anon;
grant execute on function public.is_catalog_admin() to authenticated;

create table public.courses (
  id text primary key check (id ~ '^[a-z][a-z0-9-]*$'),
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  symbol text not null default '§',
  position integer not null default 0 check (position >= 0),
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now()
);

create table public.topics (
  id text not null check (id ~ '^[a-z][a-z0-9-]*$'),
  course_id text not null references public.courses(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  description text not null default '',
  position integer not null check (position >= 0),
  page_start integer not null check (page_start > 0),
  page_end integer not null check (page_end >= page_start),
  minutes integer not null check (minutes > 0),
  primary key (course_id, id),
  unique (course_id, position)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references public.courses(id) on delete cascade,
  storage_path text not null unique,
  title text not null check (length(trim(title)) > 0),
  created_at timestamptz not null default now()
);
create index documents_course_id_idx on public.documents(course_id);

alter table public.courses enable row level security;
alter table public.topics enable row level security;
alter table public.documents enable row level security;
revoke all on public.courses, public.topics, public.documents from anon, authenticated;
grant select, insert, update, delete on public.courses, public.topics, public.documents to authenticated;

create policy courses_read on public.courses for select to authenticated
using (status = 'published' or (select public.is_catalog_admin()));
create policy courses_admin_write on public.courses for all to authenticated
using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));

create policy topics_read on public.topics for select to authenticated
using (exists (select 1 from public.courses c where c.id = course_id and c.status = 'published') or (select public.is_catalog_admin()));
create policy topics_admin_write on public.topics for all to authenticated
using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));

create policy documents_read on public.documents for select to authenticated
using (exists (select 1 from public.courses c where c.id = course_id and c.status = 'published') or (select public.is_catalog_admin()));
create policy documents_admin_write on public.documents for all to authenticated
using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('studyquest-notes', 'studyquest-notes', false, 26214400, array['application/pdf']);

create policy studyquest_notes_read on storage.objects for select to authenticated
using (bucket_id = 'studyquest-notes' and (
  (select public.is_catalog_admin()) or exists (
    select 1 from public.documents d join public.courses c on c.id = d.course_id
    where d.storage_path = name and c.status = 'published'
  )
));
create policy studyquest_notes_admin_insert on storage.objects for insert to authenticated
with check (bucket_id = 'studyquest-notes' and (select public.is_catalog_admin()));
create policy studyquest_notes_admin_update on storage.objects for update to authenticated
using (bucket_id = 'studyquest-notes' and (select public.is_catalog_admin()))
with check (bucket_id = 'studyquest-notes' and (select public.is_catalog_admin()));
create policy studyquest_notes_admin_delete on storage.objects for delete to authenticated
using (bucket_id = 'studyquest-notes' and (select public.is_catalog_admin()));
