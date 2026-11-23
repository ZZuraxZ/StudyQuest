-- Run against a migrated development project. Every fixture is rolled back.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
('00000000-0000-4000-8000-000000000001', 'student-one@studyquest.invalid', '{"role":"admin"}'),
('00000000-0000-4000-8000-000000000002', 'student-two@studyquest.invalid', '{}'),
('00000000-0000-4000-8000-000000000003', 'catalog-admin@studyquest.invalid', '{}');
insert into private.catalog_admins (user_id) values ('00000000-0000-4000-8000-000000000003');
insert into public.courses (id, title, status) values
('rls-test-published', 'RLS published fixture', 'published'),
('rls-test-draft', 'RLS draft fixture', 'draft');
insert into public.topics (id, course_id, title, position, page_start, page_end, minutes) values
('topic', 'rls-test-published', 'Published topic', 0, 1, 2, 5),
('topic', 'rls-test-draft', 'Draft topic', 0, 1, 2, 5);
insert into public.documents (course_id, storage_path, title) values
('rls-test-published', 'rls-test-published.pdf', 'Published PDF'),
('rls-test-draft', 'rls-test-draft.pdf', 'Draft PDF');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare changed integer;
begin
  if public.is_catalog_admin() then raise exception 'Metadata must not confer admin rights'; end if;
  if (select count(*) from public.courses where id like 'rls-test-%') <> 1 then raise exception 'Student catalogue visibility failed'; end if;
  if (select count(*) from public.topics where course_id like 'rls-test-%') <> 1 then raise exception 'Student topic visibility failed'; end if;
  if (select count(*) from public.documents where course_id like 'rls-test-%') <> 1 then raise exception 'Student document visibility failed'; end if;
  begin
    insert into public.courses (id,title) values ('rls-test-forbidden','Forbidden');
    raise exception 'Student created a course';
  exception when insufficient_privilege then null; end;
  update public.courses set status='draft' where id='rls-test-published';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Student modified a course'; end if;
  begin
    insert into private.catalog_admins (user_id) values ('00000000-0000-4000-8000-000000000001');
    raise exception 'Student assigned admin role';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects(bucket_id,name) values ('studyquest-notes','rls-test-forbidden.pdf');
    raise exception 'Student uploaded a document';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  if public.is_catalog_admin() then raise exception 'Second student became admin'; end if;
  if (select count(*) from public.courses where id like 'rls-test-%') <> 1 then raise exception 'Second student has a different catalogue'; end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$ begin
  if not public.is_catalog_admin() then raise exception 'Admin role unavailable'; end if;
  if (select count(*) from public.courses where id like 'rls-test-%') <> 2 then raise exception 'Admin cannot see drafts'; end if;
  insert into public.courses (id,title) values ('rls-test-admin-created','Admin fixture');
end $$;

set local role anon;
select set_config('request.jwt.claims', '{}', true);
do $$ begin
  begin
    perform id from public.courses;
    raise exception 'Guest can read catalogue';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'catalog RLS checks passed, fixtures rolled back' as result;
