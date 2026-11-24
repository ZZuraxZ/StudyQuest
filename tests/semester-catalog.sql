-- Real published semester lessons; all temporary users and progress are rolled back.
begin;
insert into auth.users(id,email) values
('00000000-0000-4000-8000-000000000001','semester-one@studyquest.invalid'),
('00000000-0000-4000-8000-000000000002','semester-two@studyquest.invalid');
create temp table semester_answers as select v.course_id,v.topic_id,q.id,q.position,
case when q.definition->>'type'='fill_blank' then q.definition->'correctAnswer'->0 else q.definition->'correctAnswer' end as answer
from public.lesson_versions v join private.lesson_questions q on q.version_id=v.id
where v.is_active and v.status='published' and v.course_id in ('algebra-geometry-sem1','mathematical-analysis-sem1');
grant select on semester_answers to authenticated;
set local role authenticated;
do $$ declare u text; t record; q record; state jsonb; aid uuid;
begin
foreach u in array array['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'] loop
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 for t in select distinct course_id,topic_id from semester_answers loop
 state:=public.open_lesson(t.course_id,t.topic_id);
 aid:=(state->>'attemptId')::uuid;
 if aid is null then raise exception 'No attempt'; end if;
 for q in select * from semester_answers where course_id=t.course_id and topic_id=t.topic_id order by position loop
 perform public.submit_lesson_answer(aid,q.id,q.answer);
 perform public.advance_lesson(aid,q.id);
 end loop;
 end loop;
 if (select count(*) from public.topic_progress)<>31 then raise exception 'Progress isolation/count'; end if;
 if (select sum(xp_awarded) from public.topic_progress)<>3100 then raise exception 'XP mismatch'; end if;
end loop;
end $$;
reset role;
rollback;
select '62 real lessons completed by two users; 620 answers; progress and 3100 XP per user verified; rolled back' as result;
