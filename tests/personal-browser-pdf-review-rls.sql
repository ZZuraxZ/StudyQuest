begin;
insert into auth.users(id,email) values
('db38a1e0-2c8f-4ed8-8b6b-67802a210001','browser-pdf-one@studyquest.invalid'),
('db38a1e0-2c8f-4ed8-8b6b-67802a210002','browser-pdf-two@studyquest.invalid');
insert into private.personal_course_pilot_users(user_id) values
('db38a1e0-2c8f-4ed8-8b6b-67802a210001'),
('db38a1e0-2c8f-4ed8-8b6b-67802a210002');
insert into public.personal_courses(id,owner_id,title,slot) values
('db38a1e0-2c8f-4ed8-8b6b-67802a210003','db38a1e0-2c8f-4ed8-8b6b-67802a210001','Test PDF',1);

set local role authenticated;
do $$
declare
  course constant uuid := 'db38a1e0-2c8f-4ed8-8b6b-67802a210003';
  owner constant uuid := 'db38a1e0-2c8f-4ed8-8b6b-67802a210001';
  sha constant text := repeat('a',64);
  topics constant jsonb := '[{"title":"Chapter 1","firstPage":1,"lastPage":2}]';
begin
  perform set_config('request.jwt.claims', json_build_object('sub',owner,'role','authenticated')::text,true);
  if public.save_personal_pdf_draft(course,sha,2,array[2],topics) then
    raise exception 'Draft accepted without PDF';
  end if;
  insert into storage.objects(bucket_id,name) values
    ('studyquest-personal-notes',owner::text || '/' || course::text || '/original.pdf');
  if public.save_personal_pdf_draft(course,sha,3,array[2],topics)
     or public.save_personal_pdf_draft(course,sha,2,array[3],topics) then
    raise exception 'Invalid page ranges accepted';
  end if;
  if not public.save_personal_pdf_draft(course,sha,2,array[2],topics) then
    raise exception 'Owner could not save draft';
  end if;
  if not public.confirm_personal_pdf_topics(course,topics,true) then
    raise exception 'Owner could not confirm draft';
  end if;
  if not public.save_personal_pdf_draft(course,sha,2,array[1],topics) then
    raise exception 'Repeated save failed';
  end if;
  if not exists(select 1 from public.personal_pdf_reviews
    where course_id=course and status='confirmed' and flagged_pages=array[2]) then
    raise exception 'Repeated save changed the existing review';
  end if;
  perform set_config('request.jwt.claims','{"sub":"db38a1e0-2c8f-4ed8-8b6b-67802a210002","role":"authenticated"}',true);
  if public.save_personal_pdf_draft(course,sha,2,array[2],topics) then
    raise exception 'Another user could save a draft';
  end if;
end;
$$;
rollback;
