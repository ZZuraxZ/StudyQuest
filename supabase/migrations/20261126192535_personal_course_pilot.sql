create table private.personal_course_pilot_users (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table private.personal_course_pilot_users enable row level security;
revoke all on private.personal_course_pilot_users from public, anon, authenticated;

create function public.has_personal_course_pilot_access()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.personal_course_pilot_users
    where user_id = (select auth.uid())
  );
$$;
revoke all on function public.has_personal_course_pilot_access() from public, anon;
grant execute on function public.has_personal_course_pilot_access() to authenticated;

create table public.personal_courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  slot integer not null check (slot between 1 and 5),
  created_at timestamptz not null default now(),
  unique (owner_id, slot)
);

alter table public.personal_courses enable row level security;
revoke all on public.personal_courses from public, anon, authenticated;
grant select on public.personal_courses to authenticated;
grant insert (title, slot) on public.personal_courses to authenticated;

create policy personal_courses_read on public.personal_courses for select to authenticated
using (owner_id = (select auth.uid()) and (select public.has_personal_course_pilot_access()));

create policy personal_courses_create on public.personal_courses for insert to authenticated
with check (owner_id = (select auth.uid()) and (select public.has_personal_course_pilot_access()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studyquest-personal-notes', 'studyquest-personal-notes', false, 3145728, array['application/pdf']);

create policy personal_notes_read on storage.objects for select to authenticated
using (
  bucket_id = 'studyquest-personal-notes' and
  (storage.foldername(name))[1] = (select auth.uid())::text and
  exists (
    select 1 from public.personal_courses c
    where c.owner_id = (select auth.uid())
      and name = c.owner_id::text || '/' || c.id::text || '/original.pdf'
  )
);

create policy personal_notes_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'studyquest-personal-notes' and
  (storage.foldername(name))[1] = (select auth.uid())::text and
  exists (
    select 1 from public.personal_courses c
    where c.owner_id = (select auth.uid())
      and name = c.owner_id::text || '/' || c.id::text || '/original.pdf'
  )
);
