create table public.lesson_versions (
  id uuid primary key default gen_random_uuid(),
  course_id text not null,
  topic_id text not null,
  version integer not null check (version > 0),
  title text not null check (length(trim(title)) > 0),
  status text not null default 'draft' check (status in ('draft','published')),
  is_active boolean not null default false,
  check (not is_active or status = 'published'),
  foreign key (course_id,topic_id) references public.topics(course_id,id),
  unique (course_id,topic_id,version),
  unique (id,course_id,topic_id)
);
create unique index lesson_versions_one_active on public.lesson_versions(course_id,topic_id) where is_active;

create table private.lesson_questions (
  version_id uuid not null references public.lesson_versions(id) on delete cascade,
  id text not null,
  position integer not null check (position >= 0),
  definition jsonb not null check (jsonb_typeof(definition)='object' and definition->>'id'=id),
  primary key (version_id,id),
  unique (version_id,position)
);
alter table private.lesson_questions enable row level security;
revoke all on private.lesson_questions from public,anon,authenticated;

create table public.lesson_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_version_id uuid not null,
  course_id text not null,
  topic_id text not null,
  mode text not null check (mode in ('full','review')),
  parent_attempt_id uuid references public.lesson_attempts(id),
  question_ids text[] not null check (cardinality(question_ids)>0),
  current_index integer not null default 0 check (current_index>=0 and current_index<cardinality(question_ids)),
  status text not null default 'active' check (status in ('active','completed')),
  xp_awarded integer not null default 0 check (xp_awarded>=0),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  foreign key (lesson_version_id,course_id,topic_id) references public.lesson_versions(id,course_id,topic_id),
  unique (user_id,parent_attempt_id,mode)
);
create unique index lesson_attempts_one_active on public.lesson_attempts(user_id,course_id,topic_id) where status='active';
create index lesson_attempts_history_idx on public.lesson_attempts(user_id,course_id,topic_id,created_at desc);
create index lesson_attempts_version_idx on public.lesson_attempts(lesson_version_id);
create index lesson_attempts_parent_idx on public.lesson_attempts(parent_attempt_id);

create table public.attempt_answers (
  attempt_id uuid not null references public.lesson_attempts(id) on delete cascade,
  question_id text not null,
  answer jsonb not null,
  answer_text text not null,
  feedback jsonb not null check (feedback->>'status' in ('correct','incorrect')),
  primary key (attempt_id,question_id)
);

create table public.topic_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null,
  topic_id text not null,
  completed_at timestamptz not null,
  best_percent integer not null check (best_percent between 0 and 100),
  xp_awarded integer not null check (xp_awarded>=0),
  first_attempt_id uuid not null references public.lesson_attempts(id),
  primary key (user_id,course_id,topic_id),
  foreign key (course_id,topic_id) references public.topics(course_id,id)
);
create index topic_progress_topic_idx on public.topic_progress(course_id,topic_id);
create index topic_progress_attempt_idx on public.topic_progress(first_attempt_id);

alter table public.lesson_versions enable row level security;
alter table public.lesson_attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.topic_progress enable row level security;
revoke all on public.lesson_versions,public.lesson_attempts,public.attempt_answers,public.topic_progress from anon,authenticated;
grant select on public.lesson_versions,public.lesson_attempts,public.attempt_answers,public.topic_progress to authenticated;
grant insert,update,delete on public.lesson_versions to authenticated;

create policy versions_read on public.lesson_versions for select to authenticated using (
  (status='published' and exists(select 1 from public.courses c where c.id=course_id and c.status='published'))
  or (select public.is_catalog_admin())
);
create policy versions_insert on public.lesson_versions for insert to authenticated with check ((select public.is_catalog_admin()));
create policy versions_update on public.lesson_versions for update to authenticated using ((select public.is_catalog_admin())) with check ((select public.is_catalog_admin()));
create policy versions_delete on public.lesson_versions for delete to authenticated using ((select public.is_catalog_admin()));
create policy attempts_read on public.lesson_attempts for select to authenticated using (
  user_id=(select auth.uid()) and exists(select 1 from public.courses c where c.id=course_id and c.status='published')
);
create policy answers_read on public.attempt_answers for select to authenticated using (
  exists(select 1 from public.lesson_attempts a where a.id=attempt_id and a.user_id=(select auth.uid()))
);
create policy progress_read on public.topic_progress for select to authenticated using (user_id=(select auth.uid()));

create function private.protect_lesson_version() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' and old.status='published' and
    (new.course_id,new.topic_id,new.version,new.status,new.title) is distinct from
    (old.course_id,old.topic_id,old.version,old.status,old.title) then
    raise exception 'Published lesson versions are immutable';
  end if;
  if new.status='published' and not exists(select 1 from private.lesson_questions where version_id=new.id) then
    raise exception 'A lesson needs questions before publication';
  end if;
  return new;
end $$;
create trigger protect_lesson_version before insert or update on public.lesson_versions
for each row execute function private.protect_lesson_version();

create function private.protect_lesson_questions() returns trigger language plpgsql set search_path='' as $$
declare v public.lesson_versions; version_id uuid;
begin
  if tg_op='DELETE' then version_id:=old.version_id; else version_id:=new.version_id; end if;
  select * into v from public.lesson_versions where id=version_id for share;
  if v.status='published' then raise exception 'Published questions are immutable'; end if;
  if tg_op='UPDATE' and old.version_id<>new.version_id then raise exception 'Question version cannot change'; end if;
  if tg_op<>'DELETE' and new.definition->>'topicId' is distinct from v.topic_id then raise exception 'Question topic mismatch'; end if;
  if tg_op='DELETE' then return old; else return new; end if;
end $$;
create trigger protect_lesson_questions before insert or update or delete on private.lesson_questions
for each row execute function private.protect_lesson_questions();

create function private.normalize_lesson_text(value text) returns text
language sql immutable set search_path='' as $$
  select lower(btrim(regexp_replace(normalize(value,NFC),
    U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+', ' ', 'g')));
$$;

create function private.grade_lesson_answer(q jsonb, answer jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare ok boolean; ids jsonb:='[]'; correct_text text; kind text:=q->>'type';
begin
  if kind='single_choice' then
    if jsonb_typeof(answer) is distinct from 'string' or not exists(
      select 1 from jsonb_array_elements(q->'options') o where o->'id'=answer
    ) then return jsonb_build_object('status','invalid','message','Выбери один из предложенных вариантов.'); end if;
    ok:=answer=q->'correctAnswer';
    ids:=jsonb_build_array(q->'correctAnswer');
  elsif kind='multiple_choice' then
    if jsonb_typeof(answer) is distinct from 'array' then
      return jsonb_build_object('status','invalid','message','Выбери варианты из списка без повторений.');
    end if;
    if jsonb_array_length(answer)=0 or exists(select 1 from jsonb_array_elements(answer) a where jsonb_typeof(a)<>'string')
      or (select count(*) from jsonb_array_elements(answer))<>(select count(distinct a) from jsonb_array_elements(answer) a)
      or exists(select 1 from jsonb_array_elements(answer) a where not exists(select 1 from jsonb_array_elements(q->'options') o where o->'id'=a))
    then return jsonb_build_object('status','invalid','message','Выбери варианты из списка без повторений.'); end if;
    ids:=q->'correctAnswer';
    ok:=jsonb_array_length(answer)=jsonb_array_length(ids) and answer @> ids;
  elsif kind='true_false' then
    if jsonb_typeof(answer) is distinct from 'boolean' then return jsonb_build_object('status','invalid','message','Выбери «Правда» или «Ложь».'); end if;
    ok:=answer=q->'correctAnswer';
    ids:=jsonb_build_array((q->'correctAnswer')::text);
    correct_text:=case when q->'correctAnswer'='true'::jsonb then 'Правда' else 'Ложь' end;
  elsif kind='fill_blank' then
    if jsonb_typeof(answer) is distinct from 'string' or length(private.normalize_lesson_text(answer#>>'{}'))=0 then
      return jsonb_build_object('status','invalid','message','Введи ответ в пропуск.');
    end if;
    if length(answer#>>'{}')>500 then return jsonb_build_object('status','invalid','message','Ответ слишком длинный. Максимум 500 символов.'); end if;
    ok:=exists(select 1 from jsonb_array_elements_text(q->'correctAnswer') a where private.normalize_lesson_text(a)=private.normalize_lesson_text(answer#>>'{}'));
    select string_agg(a,' / ') into correct_text from jsonb_array_elements_text(q->'correctAnswer') a;
  else raise exception 'Unsupported question type'; end if;
  if kind in ('single_choice','multiple_choice') then
    select string_agg(o->>'text','; ' order by pos) into correct_text
    from jsonb_array_elements(q->'options') with ordinality x(o,pos) where ids @> jsonb_build_array(o->'id');
  end if;
  return jsonb_build_object('status',case when ok then 'correct' else 'incorrect' end,
    'correctOptionIds',ids,'correctAnswerText',correct_text,'explanation',q->>'explanation','source',q->'source');
end $$;

create function private.lock_lesson_attempt(p_id uuid) returns public.lesson_attempts
language plpgsql set search_path='' as $$
declare a public.lesson_attempts;
begin
  select * into a from public.lesson_attempts t where t.id=p_id and t.user_id=(select auth.uid())
    and exists(select 1 from public.courses c where c.id=t.course_id and c.status='published') for update;
  if not found then raise exception 'Attempt unavailable' using errcode='42501'; end if;
  return a;
end $$;

create function private.lesson_snapshot(p_id uuid) returns jsonb
language plpgsql set search_path='' as $$
declare a public.lesson_attempts; questions jsonb; entries jsonb;
begin
  a:=private.lock_lesson_attempt(p_id);
  select jsonb_agg(definition-'correctAnswer'-'explanation'-'source' order by array_position(a.question_ids,id))
  into questions from private.lesson_questions where version_id=a.lesson_version_id and id=any(a.question_ids);
  select coalesce(jsonb_agg(jsonb_build_object('questionId',question_id,'answer',answer,
    'answerText',answer_text,'feedback',feedback) order by array_position(a.question_ids,question_id)),'[]')
  into entries from public.attempt_answers where attempt_id=a.id;
  return jsonb_build_object('attemptId',a.id,'versionId',a.lesson_version_id,'courseId',a.course_id,'topicId',a.topic_id,
    'questions',questions,'entries',entries,'index',a.current_index,'finished',a.status='completed',
    'isReview',a.mode='review','xpAwarded',a.xp_awarded,'persisted',true);
end $$;

create function private.open_lesson(p_course_id text,p_topic_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.lesson_versions; a public.lesson_attempts; ids text[]; uid uuid:=(select auth.uid());
begin
  if uid is null or not exists(select 1 from public.courses c join public.topics t on t.course_id=c.id
    where c.id=p_course_id and t.id=p_topic_id and c.status='published') then
    raise exception 'Lesson unavailable' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text||'/'||p_course_id||'/'||p_topic_id,0));
  select * into a from public.lesson_attempts where user_id=uid and course_id=p_course_id and topic_id=p_topic_id
    order by (status='active') desc,created_at desc,id desc limit 1;
  if found then return private.lesson_snapshot(a.id); end if;
  select * into v from public.lesson_versions where course_id=p_course_id and topic_id=p_topic_id and is_active and status='published' for share;
  if not found then raise exception 'Lesson is not published' using errcode='P0002'; end if;
  select array_agg(id order by position) into ids from private.lesson_questions where version_id=v.id;
  if cardinality(ids) is null then raise exception 'Lesson has no questions'; end if;
  insert into public.lesson_attempts(user_id,lesson_version_id,course_id,topic_id,mode,question_ids)
  values(uid,v.id,p_course_id,p_topic_id,'full',ids) returning * into a;
  return private.lesson_snapshot(a.id);
end $$;

create function private.submit_lesson_answer(p_attempt_id uuid,p_question_id text,p_answer jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.lesson_attempts; q jsonb; result jsonb; label text;
begin
  a:=private.lock_lesson_attempt(p_attempt_id);
  if exists(select 1 from public.attempt_answers where attempt_id=a.id and question_id=p_question_id) then
    return private.lesson_snapshot(a.id);
  end if;
  if a.status<>'active' or a.question_ids[a.current_index+1] is distinct from p_question_id then
    raise exception 'Question is not current' using errcode='22023';
  end if;
  select definition into q from private.lesson_questions where version_id=a.lesson_version_id and id=p_question_id;
  result:=private.grade_lesson_answer(q,p_answer);
  if result->>'status'='invalid' then return result; end if;
  if q->>'type'='true_false' then label:=case when p_answer='true'::jsonb then 'Правда' else 'Ложь' end;
  elsif q->>'type'='fill_blank' then label:=p_answer#>>'{}';
  else
    select string_agg(o->>'text','; ' order by pos) into label from jsonb_array_elements(q->'options') with ordinality x(o,pos)
    where (q->>'type'='single_choice' and o->'id'=p_answer)
      or (q->>'type'='multiple_choice' and p_answer @> jsonb_build_array(o->'id'));
  end if;
  insert into public.attempt_answers(attempt_id,question_id,answer,answer_text,feedback) values(a.id,p_question_id,p_answer,label,result);
  return private.lesson_snapshot(a.id);
end $$;

create function private.advance_lesson(p_attempt_id uuid,p_question_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a public.lesson_attempts; correct integer; percentage integer; award integer:=0;
begin
  a:=private.lock_lesson_attempt(p_attempt_id);
  if a.status='completed' then return private.lesson_snapshot(a.id); end if;
  if p_question_id is distinct from a.question_ids[a.current_index+1] then
    if array_position(a.question_ids,p_question_id)<a.current_index+1 then return private.lesson_snapshot(a.id); end if;
    raise exception 'Question is not current' using errcode='22023';
  end if;
  if not exists(select 1 from public.attempt_answers where attempt_id=a.id and question_id=a.question_ids[a.current_index+1]) then
    raise exception 'Answer the current question first' using errcode='22023';
  end if;
  if a.current_index<cardinality(a.question_ids)-1 then
    update public.lesson_attempts set current_index=current_index+1 where id=a.id;
    return private.lesson_snapshot(a.id);
  end if;
  select count(*) filter(where feedback->>'status'='correct') into correct from public.attempt_answers where attempt_id=a.id;
  percentage:=round(correct*100.0/cardinality(a.question_ids));
  if a.mode='full' then
    insert into public.topic_progress(user_id,course_id,topic_id,completed_at,best_percent,xp_awarded,first_attempt_id)
    values(a.user_id,a.course_id,a.topic_id,clock_timestamp(),percentage,correct*10,a.id)
    on conflict (user_id,course_id,topic_id) do nothing returning xp_awarded into award;
    award:=coalesce(award,0);
    update public.topic_progress set best_percent=greatest(best_percent,percentage)
    where user_id=a.user_id and course_id=a.course_id and topic_id=a.topic_id;
  end if;
  update public.lesson_attempts set status='completed',completed_at=clock_timestamp(),xp_awarded=award where id=a.id;
  return private.lesson_snapshot(a.id);
end $$;

create function private.restart_lesson(p_attempt_id uuid,p_review boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare parent public.lesson_attempts; child public.lesson_attempts; v public.lesson_versions;
  ids text[]; uid uuid:=(select auth.uid()); requested_mode text;
begin
  select * into parent from public.lesson_attempts where id=p_attempt_id and user_id=uid;
  if not found or uid is null then raise exception 'Attempt unavailable' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text||'/'||parent.course_id||'/'||parent.topic_id,0));
  parent:=private.lock_lesson_attempt(parent.id);
  if parent.status<>'completed' then raise exception 'Complete the current attempt first'; end if;
  requested_mode:=case when p_review then 'review' else 'full' end;
  select * into child from public.lesson_attempts where user_id=uid and parent_attempt_id=parent.id and mode=requested_mode;
  if found then return private.lesson_snapshot(child.id); end if;
  if exists(select 1 from public.lesson_attempts where user_id=uid and course_id=parent.course_id and topic_id=parent.topic_id and status='active') then
    raise exception 'Another attempt is active. Reload the lesson.' using errcode='40001';
  end if;
  if p_review then
    select array_agg(question_id order by array_position(parent.question_ids,question_id)) into ids
    from public.attempt_answers where attempt_id=parent.id and feedback->>'status'='incorrect';
    v.id:=parent.lesson_version_id;
    if cardinality(ids) is null then raise exception 'No mistakes to review' using errcode='22023'; end if;
  else
    select * into v from public.lesson_versions where course_id=parent.course_id and topic_id=parent.topic_id and is_active and status='published' for share;
    if not found then raise exception 'Lesson is not published'; end if;
    select array_agg(id order by position) into ids from private.lesson_questions where version_id=v.id;
  end if;
  insert into public.lesson_attempts(user_id,lesson_version_id,course_id,topic_id,mode,parent_attempt_id,question_ids)
  values(uid,v.id,parent.course_id,parent.topic_id,requested_mode,parent.id,ids) returning * into child;
  return private.lesson_snapshot(child.id);
end $$;

-- Public API wrappers keep privileged implementations outside the exposed schema.
create function public.open_lesson(p_course_id text,p_topic_id text) returns jsonb language sql security invoker set search_path=''
as $$ select private.open_lesson(p_course_id,p_topic_id); $$;
create function public.submit_lesson_answer(p_attempt_id uuid,p_question_id text,p_answer jsonb) returns jsonb language sql security invoker set search_path=''
as $$ select private.submit_lesson_answer(p_attempt_id,p_question_id,p_answer); $$;
create function public.advance_lesson(p_attempt_id uuid,p_question_id text) returns jsonb language sql security invoker set search_path=''
as $$ select private.advance_lesson(p_attempt_id,p_question_id); $$;
create function public.restart_lesson(p_attempt_id uuid,p_review boolean) returns jsonb language sql security invoker set search_path=''
as $$ select private.restart_lesson(p_attempt_id,p_review); $$;

revoke all on function private.protect_lesson_version(),private.protect_lesson_questions(),
  private.normalize_lesson_text(text),private.grade_lesson_answer(jsonb,jsonb),
  private.lock_lesson_attempt(uuid),private.lesson_snapshot(uuid) from public,anon,authenticated;
revoke all on function private.open_lesson(text,text),private.submit_lesson_answer(uuid,text,jsonb),
  private.advance_lesson(uuid,text),private.restart_lesson(uuid,boolean),
  public.open_lesson(text,text),public.submit_lesson_answer(uuid,text,jsonb),
  public.advance_lesson(uuid,text),public.restart_lesson(uuid,boolean) from public,anon,authenticated;
grant execute on function private.open_lesson(text,text),private.submit_lesson_answer(uuid,text,jsonb),
  private.advance_lesson(uuid,text),private.restart_lesson(uuid,boolean),
  public.open_lesson(text,text),public.submit_lesson_answer(uuid,text,jsonb),
  public.advance_lesson(uuid,text),public.restart_lesson(uuid,boolean) to authenticated;
