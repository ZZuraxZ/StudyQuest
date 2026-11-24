-- Real database integration test. Fixture users, courses and answers are rolled back.
begin;
insert into auth.users(id,email) values
('00000000-0000-4000-8000-000000000001','learner-one@studyquest.invalid'),
('00000000-0000-4000-8000-000000000002','learner-two@studyquest.invalid');
insert into public.courses(id,title,status) values('progress-test','Progress fixture','published');
insert into public.topics(course_id,id,title,position,page_start,page_end,minutes)
values('progress-test','recursion','Recursion fixture',0,22,34,12);
insert into public.lesson_versions(id,course_id,topic_id,version,title)
values('10000000-0000-4000-8000-000000000001','progress-test','recursion',1,'Recursion v1');
insert into private.lesson_questions(version_id,id,position,definition) values
('10000000-0000-4000-8000-000000000001','recursion-definition',0,'{"topicId":"recursion","difficulty":"easy","source":{"fragmentId":"demo-recursion-1","quote":"Рекурсия — это вызов функцией самой себя. Базовый случай завершает рекурсивные вызовы. При каждом вызове аргумент должен приближаться к базовому случаю. Вызовы хранятся в стеке вызовов.","pageStart":22,"pageEnd":22},"id":"recursion-definition","type":"single_choice","prompt":"Что называется рекурсией?","options":[{"id":"self-call","text":"Вызов функцией самой себя"},{"id":"file","text":"Запись результата в файл"},{"id":"variable","text":"Объявление переменной"}],"correctAnswer":"self-call","explanation":"В демонстрационном фрагменте рекурсия определяется как вызов функцией самой себя."}'::jsonb),
('10000000-0000-4000-8000-000000000001','recursion-conditions',1,'{"topicId":"recursion","difficulty":"easy","source":{"fragmentId":"demo-recursion-1","quote":"Рекурсия — это вызов функцией самой себя. Базовый случай завершает рекурсивные вызовы. При каждом вызове аргумент должен приближаться к базовому случаю. Вызовы хранятся в стеке вызовов.","pageStart":22,"pageEnd":22},"id":"recursion-conditions","type":"multiple_choice","prompt":"Какие условия завершения рекурсии названы в конспекте?","options":[{"id":"base-case","text":"Наличие базового случая"},{"id":"convergence","text":"Приближение аргумента к базовому случаю"},{"id":"file","text":"Сохранение каждого вызова в файл"}],"correctAnswer":["base-case","convergence"],"explanation":"Базовый случай завершает вызовы, а изменение аргумента позволяет до него дойти."}'::jsonb),
('10000000-0000-4000-8000-000000000001','recursion-base-case',2,'{"topicId":"recursion","difficulty":"easy","source":{"fragmentId":"demo-recursion-1","quote":"Рекурсия — это вызов функцией самой себя. Базовый случай завершает рекурсивные вызовы. При каждом вызове аргумент должен приближаться к базовому случаю. Вызовы хранятся в стеке вызовов.","pageStart":22,"pageEnd":22},"id":"recursion-base-case","type":"true_false","prompt":"Базовый случай нужен, чтобы продолжать рекурсивные вызовы бесконечно.","correctAnswer":false,"explanation":"Базовый случай завершает рекурсивные вызовы."}'::jsonb),
('10000000-0000-4000-8000-000000000001','recursion-stack',3,'{"topicId":"recursion","difficulty":"easy","source":{"fragmentId":"demo-recursion-1","quote":"Рекурсия — это вызов функцией самой себя. Базовый случай завершает рекурсивные вызовы. При каждом вызове аргумент должен приближаться к базовому случаю. Вызовы хранятся в стеке вызовов.","pageStart":22,"pageEnd":22},"id":"recursion-stack","type":"fill_blank","prompt":"Рекурсивные вызовы хранятся в ___.","correctAnswer":["стеке вызовов","стеке"],"explanation":"Вызовы хранятся в стеке вызовов. Принимается также краткая формулировка «стеке»."}'::jsonb);
update private.lesson_questions set definition=jsonb_set(definition || '{"privateNote":"private-note-token"}'::jsonb,'{options,0,isCorrectHint}','true') where version_id='10000000-0000-4000-8000-000000000001' and id='recursion-definition';
update public.lesson_versions set status='published',is_active=true where id='10000000-0000-4000-8000-000000000001';
do $$ declare c jsonb; q jsonb; actual text; begin
for c in select value from jsonb_array_elements('[["recursion-definition",null,"invalid"],["recursion-definition","","invalid"],["recursion-definition",true,"invalid"],["recursion-definition",false,"invalid"],["recursion-definition",0,"invalid"],["recursion-definition",{},"invalid"],["recursion-definition",[],"invalid"],["recursion-definition",["file"],"invalid"],["recursion-definition",["base-case","convergence"],"invalid"],["recursion-definition",["convergence","base-case"],"invalid"],["recursion-definition",["base-case","base-case"],"invalid"],["recursion-definition",["unknown"],"invalid"],["recursion-definition","file","incorrect"],["recursion-definition","self-call","correct"],["recursion-definition","стеке","invalid"],["recursion-definition"," СТЕКЕ\n ВЫЗОВОВ ","invalid"],["recursion-definition","стеке!","invalid"],["recursion-definition","стеке вызовов","invalid"],["recursion-conditions",null,"invalid"],["recursion-conditions","","invalid"],["recursion-conditions",true,"invalid"],["recursion-conditions",false,"invalid"],["recursion-conditions",0,"invalid"],["recursion-conditions",{},"invalid"],["recursion-conditions",[],"invalid"],["recursion-conditions",["file"],"incorrect"],["recursion-conditions",["base-case","convergence"],"correct"],["recursion-conditions",["convergence","base-case"],"correct"],["recursion-conditions",["base-case","base-case"],"invalid"],["recursion-conditions",["unknown"],"invalid"],["recursion-conditions","file","invalid"],["recursion-conditions","self-call","invalid"],["recursion-conditions","стеке","invalid"],["recursion-conditions"," СТЕКЕ\n ВЫЗОВОВ ","invalid"],["recursion-conditions","стеке!","invalid"],["recursion-conditions","стеке вызовов","invalid"],["recursion-base-case",null,"invalid"],["recursion-base-case","","invalid"],["recursion-base-case",true,"incorrect"],["recursion-base-case",false,"correct"],["recursion-base-case",0,"invalid"],["recursion-base-case",{},"invalid"],["recursion-base-case",[],"invalid"],["recursion-base-case",["file"],"invalid"],["recursion-base-case",["base-case","convergence"],"invalid"],["recursion-base-case",["convergence","base-case"],"invalid"],["recursion-base-case",["base-case","base-case"],"invalid"],["recursion-base-case",["unknown"],"invalid"],["recursion-base-case","file","invalid"],["recursion-base-case","self-call","invalid"],["recursion-base-case","стеке","invalid"],["recursion-base-case"," СТЕКЕ\n ВЫЗОВОВ ","invalid"],["recursion-base-case","стеке!","invalid"],["recursion-base-case","стеке вызовов","invalid"],["recursion-stack",null,"invalid"],["recursion-stack","","invalid"],["recursion-stack",true,"invalid"],["recursion-stack",false,"invalid"],["recursion-stack",0,"invalid"],["recursion-stack",{},"invalid"],["recursion-stack",[],"invalid"],["recursion-stack",["file"],"invalid"],["recursion-stack",["base-case","convergence"],"invalid"],["recursion-stack",["convergence","base-case"],"invalid"],["recursion-stack",["base-case","base-case"],"invalid"],["recursion-stack",["unknown"],"invalid"],["recursion-stack","file","incorrect"],["recursion-stack","self-call","incorrect"],["recursion-stack","стеке","correct"],["recursion-stack"," СТЕКЕ\n ВЫЗОВОВ ","correct"],["recursion-stack","стеке!","incorrect"],["recursion-stack","стеке вызовов","correct"]]'::jsonb) loop
select definition into q from private.lesson_questions where version_id='10000000-0000-4000-8000-000000000001' and id=c->>0;
actual:=private.grade_lesson_answer(q,c->1)->>'status';
if actual is distinct from c->>2 then raise exception 'Grading parity failed for %: %',c,actual; end if;
end loop; end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
declare s jsonb; a uuid; review_id uuid; next_id uuid;
begin
  s:=public.open_lesson('progress-test','recursion'); a:=(s->>'attemptId')::uuid;
  perform set_config('studyquest.test_attempt',a::text,true);
  if jsonb_array_length(s->'questions')<>4 or s->>'index'<>'0' then raise exception 'Invalid initial state'; end if;
  if exists(select 1 from jsonb_array_elements(s->'questions') q where q ? 'correctAnswer' or q ? 'explanation' or q ? 'source') then raise exception 'Solutions leaked'; end if;
  if (s->'questions')::text like '%private-note-token%' or (s->'questions')::text like '%isCorrectHint%' then raise exception 'Private fields leaked'; end if;
  if public.open_lesson('progress-test','recursion')->>'attemptId'<>a::text then raise exception 'Duplicate initial attempt'; end if;
  s:=public.submit_lesson_answer(a,'recursion-definition','null');
  if s->>'status'<>'invalid' then raise exception 'Empty response was accepted'; end if;
  begin
    perform public.advance_lesson(a,'recursion-definition');
    raise exception 'Unanswered question was skipped';
  exception when invalid_parameter_value then null; end;
  s:=public.submit_lesson_answer(a,'recursion-definition','"file"');
  s:=public.submit_lesson_answer(a,'recursion-definition','"self-call"');
  if s->'entries'->0->>'answer'<>'file' or s->'entries'->0->'feedback'->>'status'<>'incorrect' then raise exception 'First answer overwritten'; end if;
  if jsonb_array_length(public.open_lesson('progress-test','recursion')->'entries')<>1 then raise exception 'Answer did not persist'; end if;
  s:=public.advance_lesson(a,'recursion-definition');
  s:=public.advance_lesson(a,'recursion-definition');
  if s->>'index'<>'1' then raise exception 'Repeated advance changed index'; end if;
  begin
    perform public.submit_lesson_answer(a,'recursion-stack','"стеке"');
    raise exception 'Future question accepted';
  exception when invalid_parameter_value then null; end;
  s:=public.submit_lesson_answer(a,'recursion-conditions','["convergence","base-case"]');
  s:=public.advance_lesson(a,'recursion-conditions');
  s:=public.submit_lesson_answer(a,'recursion-base-case','false');
  s:=public.advance_lesson(a,'recursion-base-case');
  s:=public.submit_lesson_answer(a,'recursion-stack','"СТЕКЕ  ВЫЗОВОВ"');
  s:=public.advance_lesson(a,'recursion-stack');
  if s->>'finished'<>'true' or s->>'xpAwarded'<>'30' then raise exception 'Incorrect completion'; end if;
  s:=public.advance_lesson(a,'recursion-stack');
  if s->>'xpAwarded'<>'30' or (select sum(xp_awarded) from public.topic_progress)<>30 then raise exception 'XP duplicated'; end if;
  if (select best_percent from public.topic_progress)<>75 then raise exception 'Wrong accuracy'; end if;
  if public.open_lesson('progress-test','recursion')->>'finished'<>'true' then raise exception 'Completed result not restored'; end if;
  s:=public.restart_lesson(a,true); review_id:=(s->>'attemptId')::uuid;
  if jsonb_array_length(s->'questions')<>1 or s->>'isReview'<>'true' then raise exception 'Review includes correct questions'; end if;
  if public.restart_lesson(a,true)->>'attemptId'<>review_id::text then raise exception 'Review duplicated'; end if;
  s:=public.submit_lesson_answer(review_id,'recursion-definition','"self-call"');
  s:=public.advance_lesson(review_id,'recursion-definition');
  if s->>'xpAwarded'<>'0' or (select best_percent from public.topic_progress)<>75 then raise exception 'Review inflated XP or accuracy'; end if;
  s:=public.restart_lesson(review_id,false); next_id:=(s->>'attemptId')::uuid;
  if jsonb_array_length(s->'questions')<>4 or s->>'index'<>'0' then raise exception 'Full restart failed'; end if;
  if public.restart_lesson(review_id,false)->>'attemptId'<>next_id::text then raise exception 'Full restart duplicated'; end if;
  perform set_config('studyquest.test_active',next_id::text,true);
end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$ declare s jsonb; foreign_attempt uuid:=current_setting('studyquest.test_attempt')::uuid;
begin
  s:=public.open_lesson('progress-test','recursion');
  if jsonb_array_length(s->'entries')<>0 then raise exception 'Progress mixed between students'; end if;
  if (select count(*) from public.lesson_attempts)<>1 or (select count(*) from public.attempt_answers)<>0 or (select count(*) from public.topic_progress)<>0 then raise exception 'Another student data visible'; end if;
  begin
    perform public.submit_lesson_answer(foreign_attempt,'recursion-definition','"self-call"');
    raise exception 'Foreign attempt writable';
  exception when insufficient_privilege then null; end;
  begin
    perform public.advance_lesson(foreign_attempt,'recursion-definition');
    raise exception 'Foreign attempt can advance';
  exception when insufficient_privilege then null; end;
  begin
    perform public.restart_lesson(foreign_attempt,true);
    raise exception 'Foreign attempt can restart';
  exception when insufficient_privilege then null; end;
  begin
    update public.lesson_attempts set xp_awarded=10000;
    raise exception 'Direct attempt writes allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform definition from private.lesson_questions;
    raise exception 'Solutions are readable';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
do $$ declare blocked boolean:=false;
begin
  begin
    update private.lesson_questions set definition=jsonb_set(definition,'{prompt}','"Changed"') where version_id='10000000-0000-4000-8000-000000000001';
  exception when raise_exception then blocked:=true; end;
  if not blocked then raise exception 'Published snapshot was modified'; end if;
end $$;
update public.lesson_versions set is_active=false where id='10000000-0000-4000-8000-000000000001';
insert into public.lesson_versions(id,course_id,topic_id,version,title)
values('10000000-0000-4000-8000-000000000002','progress-test','recursion',2,'Recursion v2');
insert into private.lesson_questions(version_id,id,position,definition)
select '10000000-0000-4000-8000-000000000002',id,position,jsonb_set(definition,'{prompt}',to_jsonb('Version two question'::text))
from private.lesson_questions where version_id='10000000-0000-4000-8000-000000000001';
update public.lesson_versions set status='published',is_active=true where id='10000000-0000-4000-8000-000000000002';

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$ declare s jsonb; a uuid:=current_setting('studyquest.test_active')::uuid;
begin
  s:=public.open_lesson('progress-test','recursion');
  if s->>'versionId'<>'10000000-0000-4000-8000-000000000001' then raise exception 'Active attempt switched version'; end if;
  s:=public.submit_lesson_answer(a,'recursion-definition','"self-call"');
  s:=public.advance_lesson(a,'recursion-definition');
  s:=public.submit_lesson_answer(a,'recursion-conditions','["base-case","convergence"]');
  s:=public.advance_lesson(a,'recursion-conditions');
  s:=public.submit_lesson_answer(a,'recursion-base-case','false');
  s:=public.advance_lesson(a,'recursion-base-case');
  s:=public.submit_lesson_answer(a,'recursion-stack','"стеке"');
  s:=public.advance_lesson(a,'recursion-stack');
  if s->>'xpAwarded'<>'0' or (select best_percent from public.topic_progress)<>100 or (select xp_awarded from public.topic_progress)<>30 then raise exception 'Repeat XP or best score incorrect'; end if;
  s:=public.restart_lesson(a,false);
  if s->>'versionId'<>'10000000-0000-4000-8000-000000000002' then raise exception 'Restart did not use new version'; end if;
end $$;

set local role anon;
select set_config('request.jwt.claims','{}',true);
do $$ begin
  begin
    perform public.open_lesson('progress-test','recursion');
    raise exception 'Guest opened a lesson';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.courses set status='draft' where id='progress-test';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$ begin
  if (select count(*) from public.attempt_answers)<>0 then raise exception 'Unpublished course answers still visible'; end if;
  begin
    perform public.open_lesson('progress-test','recursion');
    raise exception 'Unpublished course opened';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'lesson persistence, XP, versioning and RLS checks passed; fixtures rolled back' as result;
