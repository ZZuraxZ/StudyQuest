-- Explicit projection keeps future private fields out of the initial browser payload.
create or replace function private.lesson_snapshot(p_id uuid) returns jsonb
language plpgsql set search_path='' as $$
declare a public.lesson_attempts; questions jsonb; entries jsonb;
begin
  a:=private.lock_lesson_attempt(p_id);
  select jsonb_agg(
    jsonb_build_object('id',q.id,'topicId',q.definition->>'topicId',
      'prompt',q.definition->>'prompt','difficulty',q.definition->>'difficulty','type',q.definition->>'type')
    || case when q.definition->>'type' in ('single_choice','multiple_choice') then
      jsonb_build_object('options',(
        select jsonb_agg(jsonb_build_object('id',o->>'id','text',o->>'text') order by pos)
        from jsonb_array_elements(q.definition->'options') with ordinality x(o,pos)
      ))
    else '{}'::jsonb end
    order by array_position(a.question_ids,q.id)
  ) into questions from private.lesson_questions q where version_id=a.lesson_version_id and q.id=any(a.question_ids);
  select coalesce(jsonb_agg(jsonb_build_object('questionId',question_id,'answer',answer,
    'answerText',answer_text,'feedback',feedback) order by array_position(a.question_ids,question_id)),'[]')
  into entries from public.attempt_answers where attempt_id=a.id;
  return jsonb_build_object('attemptId',a.id,'versionId',a.lesson_version_id,'courseId',a.course_id,'topicId',a.topic_id,
    'questions',questions,'entries',entries,'index',a.current_index,'finished',a.status='completed',
    'isReview',a.mode='review','xpAwarded',a.xp_awarded,'persisted',true);
end $$;
