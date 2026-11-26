-- Run after the personal course and PDF review migrations.
begin;
insert into auth.users(id,email) values
('fad06860-ac4a-4701-9423-55c7748e50c1','review-qa-one@studyquest.invalid'),
('fad06860-ac4a-4701-9423-55c7748e50c2','review-qa-two@studyquest.invalid');
insert into private.personal_course_pilot_users(user_id) values
('fad06860-ac4a-4701-9423-55c7748e50c1'),
('fad06860-ac4a-4701-9423-55c7748e50c2');
insert into public.personal_courses(id,owner_id,title,slot) values
('fad06860-ac4a-4701-9423-55c7748e50d1','fad06860-ac4a-4701-9423-55c7748e50c1','First course',1),
('fad06860-ac4a-4701-9423-55c7748e50d2','fad06860-ac4a-4701-9423-55c7748e50c2','Second course',1);
insert into public.personal_pdf_reviews(course_id,source_sha256,status,page_count,flagged_pages,draft_topics) values
('fad06860-ac4a-4701-9423-55c7748e50d1',repeat('a',64),'needs_review',3,array[2],'[{"title":"Draft","firstPage":1,"lastPage":3}]'),
('fad06860-ac4a-4701-9423-55c7748e50d2',repeat('b',64),'failed',null,'{}',null);

set local role authenticated;
do $$ declare
  first_course constant uuid:='fad06860-ac4a-4701-9423-55c7748e50d1';
  second_course constant uuid:='fad06860-ac4a-4701-9423-55c7748e50d2';
  valid_topics constant jsonb:='[{"title":"One","firstPage":1,"lastPage":1},{"title":"Two","firstPage":2,"lastPage":3}]';
  bad_topics jsonb;
begin
  perform set_config('request.jwt.claims','{"sub":"fad06860-ac4a-4701-9423-55c7748e50c1","role":"authenticated"}',true);
  if (select count(*) from public.personal_pdf_reviews)<>1 or
     exists(select 1 from public.personal_pdf_reviews where course_id=second_course) or
     public.confirm_personal_pdf_topics(second_course,valid_topics,true) then
    raise exception 'Another owner review is reachable';
  end if;
  if public.confirm_personal_pdf_topics(first_course,valid_topics,false) then
    raise exception 'Flagged pages were not acknowledged';
  end if;
  for bad_topics in select value from jsonb_array_elements('[
    null, {}, [], [{"title":"Gap","firstPage":2,"lastPage":3}],
    [{"title":"Bad","firstPage":1,"lastPage":2.5}],
    [{"title":"Missing end","firstPage":1,"lastPage":2}],
    [{"title":"One","firstPage":1,"lastPage":2},{"title":"Overlap","firstPage":2,"lastPage":3}]
  ]'::jsonb) loop
    if public.confirm_personal_pdf_topics(first_course,bad_topics,true) then
      raise exception 'Invalid page layout was accepted';
    end if;
  end loop;
  if not public.confirm_personal_pdf_topics(first_course,valid_topics,true) or
     not public.confirm_personal_pdf_topics(first_course,valid_topics,true) or
     public.confirm_personal_pdf_topics(first_course,'[{"title":"Edited","firstPage":1,"lastPage":3}]',true) then
    raise exception 'Confirmation is not idempotent or write-once';
  end if;
  if (select confirmed_topics from public.personal_pdf_reviews where course_id=first_course) is distinct from valid_topics then
    raise exception 'Confirmed structure was not persisted';
  end if;
  begin
    update public.personal_pdf_reviews set status='failed' where course_id=first_course;
    raise exception 'Direct write was accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"sub":"fad06860-ac4a-4701-9423-55c7748e50c2","role":"authenticated"}',true);
  if (select count(*) from public.personal_pdf_reviews)<>1 or
     public.confirm_personal_pdf_topics(first_course,valid_topics,true) or
     public.confirm_personal_pdf_topics(second_course,valid_topics,true) then
    raise exception 'Foreign or failed PDF could be confirmed';
  end if;
end $$;
reset role;
rollback;
select 'personal PDF review RLS and confirmation passed; fixtures rolled back' as result;
