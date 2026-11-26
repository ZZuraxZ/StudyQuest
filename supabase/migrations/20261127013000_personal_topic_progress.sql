create table public.personal_topic_progress (
  course_id uuid not null references public.personal_courses(id) on delete cascade,
  topic integer not null check (topic between 1 and 300),
  best_correct integer not null check (best_correct between 0 and 10),
  xp_awarded integer not null check (xp_awarded between 0 and 100),
  primary key (course_id, topic)
);

alter table public.personal_topic_progress enable row level security;
revoke all on public.personal_topic_progress from public, anon, authenticated;
grant select on public.personal_topic_progress to authenticated;
create policy personal_topic_progress_read on public.personal_topic_progress
for select to authenticated using (
  exists (select 1 from public.personal_courses c
    where c.id = course_id and c.owner_id = (select auth.uid()))
);

create function public.record_personal_topic_completion(
  p_course_id uuid, p_owner_id uuid, p_topic integer, p_correct integer
) returns integer language plpgsql security invoker set search_path = '' as $$
declare award integer;
begin
  if not exists (
    select 1 from public.personal_courses c
    join public.personal_pdf_reviews r on r.course_id = c.id
    where c.id = p_course_id and c.owner_id = p_owner_id and r.status = 'confirmed'
      and p_topic between 1 and jsonb_array_length(r.confirmed_topics)
  ) then
    raise exception 'Personal topic unavailable';
  end if;
  insert into public.personal_topic_progress(course_id, topic, best_correct, xp_awarded)
  values (p_course_id, p_topic, p_correct, p_correct * 10)
  on conflict do nothing returning xp_awarded into award;
  if award is null then
    update public.personal_topic_progress set best_correct = greatest(best_correct, p_correct)
    where course_id = p_course_id and topic = p_topic;
  end if;
  return coalesce(award, 0);
end;
$$;

grant select, insert, update on public.personal_topic_progress to service_role;
grant select on public.personal_courses to service_role;
revoke all on function public.record_personal_topic_completion(uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.record_personal_topic_completion(uuid, uuid, integer, integer) to service_role;
