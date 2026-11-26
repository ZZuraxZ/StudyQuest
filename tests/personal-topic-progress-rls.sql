begin;
insert into auth.users(id,email) values
('e606d52f-9edf-4ac0-ac00-a00000000001','personal-progress-one@studyquest.invalid'),
('e606d52f-9edf-4ac0-ac00-a00000000002','personal-progress-two@studyquest.invalid');
insert into private.personal_course_pilot_users(user_id) values
('e606d52f-9edf-4ac0-ac00-a00000000001'), ('e606d52f-9edf-4ac0-ac00-a00000000002');
insert into public.personal_courses(id,owner_id,title,slot) values
('e606d52f-9edf-4ac0-ac00-b00000000001','e606d52f-9edf-4ac0-ac00-a00000000001','XP test',1);
insert into public.personal_pdf_reviews(course_id,source_sha256,status,page_count,draft_topics,confirmed_topics)
values ('e606d52f-9edf-4ac0-ac00-b00000000001',repeat('a',64),'confirmed',1,
  '[{"title":"One","firstPage":1,"lastPage":1}]','[{"title":"One","firstPage":1,"lastPage":1}]');

set local role service_role;
do $$
declare
  course constant uuid := 'e606d52f-9edf-4ac0-ac00-b00000000001';
  owner constant uuid := 'e606d52f-9edf-4ac0-ac00-a00000000001';
begin
  if public.record_personal_topic_completion(course, owner, 1, 6) <> 60 then
    raise exception 'First completion must award 60 XP';
  end if;
  if public.record_personal_topic_completion(course, owner, 1, 9) <> 0 then
    raise exception 'Retry must award zero XP';
  end if;
  if not exists (select 1 from public.personal_topic_progress
       where course_id = course and topic = 1 and best_correct = 9 and xp_awarded = 60) then
    raise exception 'First completion and retry must keep one XP award';
  end if;
end $$;

set local role authenticated;
do $$
declare
  course constant uuid := 'e606d52f-9edf-4ac0-ac00-b00000000001';
  owner constant uuid := 'e606d52f-9edf-4ac0-ac00-a00000000001';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated')::text, true);
  if not exists (select 1 from public.personal_topic_progress where course_id = course) then
    raise exception 'Owner cannot read progress';
  end if;
  begin
    perform public.record_personal_topic_completion(course, owner, 1, 10);
    raise exception 'Browser role can award XP';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"sub":"e606d52f-9edf-4ac0-ac00-a00000000002","role":"authenticated"}',true);
  if exists (select 1 from public.personal_topic_progress where course_id = course) then
    raise exception 'Another user can read progress';
  end if;
end $$;
rollback;
