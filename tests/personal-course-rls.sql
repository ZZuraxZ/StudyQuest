-- Run after the personal-course, upload-limit, tag and quota removal migrations.
begin;
do $$ begin
  if (select file_size_limit from storage.buckets where id='studyquest-personal-notes') is distinct from 52428800 then
    raise exception 'Personal PDF storage limit differs from the app limit';
  end if;
end $$;
insert into auth.users(id,email) values
('fad06860-ac4a-4701-9423-55c7748e50c1','personal-qa-one@studyquest.invalid'),
('fad06860-ac4a-4701-9423-55c7748e50c2','personal-qa-two@studyquest.invalid'),
('fad06860-ac4a-4701-9423-55c7748e50c3','personal-qa-disabled@studyquest.invalid');
insert into private.personal_course_pilot_users(user_id) values
('fad06860-ac4a-4701-9423-55c7748e50c1'),
('fad06860-ac4a-4701-9423-55c7748e50c2');
insert into public.personal_courses(id,owner_id,title,slot) values
('fad06860-ac4a-4701-9423-55c7748e50d1','fad06860-ac4a-4701-9423-55c7748e50c1','First course',1),
('fad06860-ac4a-4701-9423-55c7748e50d2','fad06860-ac4a-4701-9423-55c7748e50c2','Second course',1);

set local role authenticated;
do $$ declare
  first_path constant text:='fad06860-ac4a-4701-9423-55c7748e50c1/fad06860-ac4a-4701-9423-55c7748e50d1/original.pdf';
  second_path constant text:='fad06860-ac4a-4701-9423-55c7748e50c2/fad06860-ac4a-4701-9423-55c7748e50d2/original.pdf';
begin
  perform set_config('request.jwt.claims','{"sub":"fad06860-ac4a-4701-9423-55c7748e50c1","role":"authenticated"}',true);
  if not public.has_personal_course_pilot_access() or (select count(*) from public.personal_courses)<>1 then
    raise exception 'First owner cannot read only their own course';
  end if;
  insert into public.personal_courses(title,slot,tag) values ('Allowed',2,'Алгебра');
  if not exists (select 1 from public.personal_courses where slot=2 and tag='Алгебра') or
     not exists (select 1 from public.personal_courses where slot=1 and tag='Без тега') then
    raise exception 'Personal tag or existing-note default is missing';
  end if;
  begin
    insert into public.personal_courses(title,slot,tag) values ('Invalid tag',3,' ');
    raise exception 'Blank tag was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.personal_courses(title,slot) values ('Duplicate slot',2);
    raise exception 'Duplicate slot was accepted';
  exception when unique_violation then null;
  end;
  insert into public.personal_courses(title,tag)
  select 'Additional ' || n, 'Алгебра' from generate_series(1, 6) n;
  if (select count(*) from public.personal_courses where tag='Алгебра') <> 7 then
    raise exception 'Tag still has a five-note limit';
  end if;
  begin
    insert into public.personal_courses(owner_id,title,slot)
    values ('fad06860-ac4a-4701-9423-55c7748e50c2','Forged',3);
    raise exception 'Forged owner was accepted';
  exception when insufficient_privilege then null;
  end;
  insert into storage.objects(bucket_id,name) values ('studyquest-personal-notes',first_path);
  if not exists (select 1 from storage.objects where bucket_id='studyquest-personal-notes' and name=first_path) then
    raise exception 'Owner cannot read own PDF';
  end if;
  begin
    insert into storage.objects(bucket_id,name) values ('studyquest-personal-notes',second_path);
    raise exception 'Another owner folder was writable';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects(bucket_id,name) values ('studyquest-personal-notes',replace(first_path,'original.pdf','extra.pdf'));
    raise exception 'Extra file was accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects(bucket_id,name) values ('studyquest-personal-notes',first_path);
    raise exception 'Duplicate PDF was accepted';
  exception when unique_violation then null;
  end;
  update storage.objects set name=first_path where bucket_id='studyquest-personal-notes' and name=first_path;
  if found then raise exception 'PDF was writable after upload'; end if;
  begin
    delete from storage.objects where bucket_id='studyquest-personal-notes' and name=first_path;
    if found then raise exception 'PDF was deletable by owner'; end if;
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims','{"sub":"fad06860-ac4a-4701-9423-55c7748e50c2","role":"authenticated"}',true);
  insert into storage.objects(bucket_id,name) values ('studyquest-personal-notes',second_path);
  if (select count(*) from public.personal_courses)<>1 or
     exists (select 1 from public.personal_courses where tag='Алгебра') or
     (select count(*) from storage.objects where bucket_id='studyquest-personal-notes')<>1 or
     exists (select 1 from storage.objects where name=first_path) then
    raise exception 'Owner isolation failed';
  end if;

  perform set_config('request.jwt.claims','{"sub":"fad06860-ac4a-4701-9423-55c7748e50c3","role":"authenticated"}',true);
  if public.has_personal_course_pilot_access() or
     exists (select 1 from public.personal_courses) or
     exists (select 1 from storage.objects where bucket_id='studyquest-personal-notes') then
    raise exception 'Uninvited user saw pilot data';
  end if;
  begin
    insert into public.personal_courses(title,slot) values ('Uninvited',1);
    raise exception 'Uninvited user created a course';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform id from public.personal_courses;
    raise exception 'Anonymous course table access';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback;
select 'personal course pilot RLS checks passed; fixtures rolled back' as result;
