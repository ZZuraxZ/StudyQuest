begin;
insert into auth.users(id,email) values
('d925207e-b80d-4671-9fbf-18e599680001','cloud-generation-one@studyquest.invalid'),
('d925207e-b80d-4671-9fbf-18e599680002','cloud-generation-two@studyquest.invalid');
insert into private.personal_course_pilot_users(user_id) values
('d925207e-b80d-4671-9fbf-18e599680001'), ('d925207e-b80d-4671-9fbf-18e599680002');
insert into public.personal_courses(id,owner_id,title,slot) values
('d925207e-b80d-4671-9fbf-18e599680003','d925207e-b80d-4671-9fbf-18e599680001','Cloud fixture',1);
set local role service_role;
do $$
declare
  course constant uuid := 'd925207e-b80d-4671-9fbf-18e599680003';
  sha constant text := repeat('a',64);
begin
  if not public.reserve_personal_provider_call(1) then
    raise exception 'First request did not reserve quota';
  end if;
  if public.reserve_personal_provider_call(1) then
    raise exception 'Paid request limit exceeded';
  end if;
  if not public.claim_personal_question_generation(course,1,sha,1) then
    raise exception 'First claim rejected';
  end if;
  if public.claim_personal_question_generation(course,1,sha,2) then
    raise exception 'Concurrent claim accepted';
  end if;
  update public.personal_question_sets set questions='[1,2,3,4,5,6,7,8,9,10]',lease_until='epoch'
    where course_id=course;
  if public.claim_personal_question_generation(course,1,sha,1)
     or public.claim_personal_question_generation(course,1,repeat('b',64),2) then
    raise exception 'Stale generation or changed source accepted';
  end if;
  if not public.claim_personal_question_generation(course,1,sha,2) then
    raise exception 'Regeneration rejected';
  end if;
  if not exists(select 1 from public.personal_question_sets where course_id=course and questions is not null and generation=1) then
    raise exception 'Regeneration removed the existing draft';
  end if;
end $$;
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims','{"sub":"d925207e-b80d-4671-9fbf-18e599680001","role":"authenticated"}',true);
  if not exists(select 1 from public.personal_question_sets where course_id='d925207e-b80d-4671-9fbf-18e599680003') then
    raise exception 'Owner cannot read question set';
  end if;
  begin
    perform public.reserve_personal_provider_call(1);
    raise exception 'Client can reserve paid calls directly';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"sub":"d925207e-b80d-4671-9fbf-18e599680002","role":"authenticated"}',true);
  if exists(select 1 from public.personal_question_sets where course_id='d925207e-b80d-4671-9fbf-18e599680003') then
    raise exception 'Question set disclosed to another account';
  end if;
end $$;
rollback;
