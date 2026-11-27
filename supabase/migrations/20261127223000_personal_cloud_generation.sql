create table public.personal_question_sets (
  course_id uuid not null references public.personal_courses(id) on delete cascade,
  topic integer not null check (topic between 1 and 300),
  source_sha256 text not null check (source_sha256 ~ '^[a-f0-9]{64}$'),
  generation bigint not null check (generation > 0),
  questions jsonb,
  lease_until timestamptz not null,
  lease_generation bigint not null,
  primary key (course_id, topic),
  check (questions is null or (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) = 10))
);
alter table public.personal_question_sets enable row level security;
revoke all on public.personal_question_sets from public, anon, authenticated;
grant select on public.personal_question_sets to authenticated;
grant select, insert, update on public.personal_question_sets to service_role;
create policy personal_question_sets_read on public.personal_question_sets for select to authenticated
using (exists(select 1 from public.personal_courses c where c.id = course_id and c.owner_id = (select auth.uid())));

create table private.personal_provider_budget (
  day date primary key,
  calls integer not null check (calls > 0)
);
revoke all on private.personal_provider_budget from public, anon, authenticated;

create function public.claim_personal_question_generation(
  p_course uuid, p_topic integer, p_sha text, p_generation bigint
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.personal_question_sets(course_id,topic,source_sha256,generation,lease_until,lease_generation)
  values(p_course,p_topic,p_sha,p_generation,clock_timestamp()+interval '6 minutes',p_generation)
  on conflict (course_id,topic) do update set lease_until=excluded.lease_until, lease_generation=excluded.lease_generation
  where public.personal_question_sets.lease_until < clock_timestamp()
    and (public.personal_question_sets.questions is null or public.personal_question_sets.generation < excluded.generation)
    and public.personal_question_sets.source_sha256 = excluded.source_sha256;
  return found;
end $$;
revoke all on function public.claim_personal_question_generation(uuid,integer,text,bigint) from public, anon, authenticated;
grant execute on function public.claim_personal_question_generation(uuid,integer,text,bigint) to service_role;

create function public.reserve_personal_provider_call(p_limit integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit not between 1 and 50 then return false; end if;
  insert into private.personal_provider_budget(day,calls) values((clock_timestamp() at time zone 'UTC')::date,1)
  on conflict(day) do update set calls=private.personal_provider_budget.calls+1
  where private.personal_provider_budget.calls < p_limit;
  return found;
end $$;
revoke all on function public.reserve_personal_provider_call(integer) from public, anon, authenticated;
grant execute on function public.reserve_personal_provider_call(integer) to service_role;
