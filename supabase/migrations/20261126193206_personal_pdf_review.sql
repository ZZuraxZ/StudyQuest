create table public.personal_pdf_reviews (
  course_id uuid primary key references public.personal_courses(id) on delete cascade,
  source_sha256 text not null check (source_sha256 ~ '^[a-f0-9]{64}$'),
  status text not null check (status in ('failed', 'needs_review', 'confirmed')),
  page_count integer check (page_count between 1 and 300),
  flagged_pages integer[] not null default '{}',
  draft_topics jsonb,
  confirmed_topics jsonb,
  check (
    (status = 'failed' and page_count is null and draft_topics is null and confirmed_topics is null) or
    (status in ('needs_review', 'confirmed') and page_count is not null and draft_topics is not null and
      ((status = 'confirmed') = (confirmed_topics is not null)))
  )
);

alter table public.personal_pdf_reviews enable row level security;
revoke all on public.personal_pdf_reviews from public, anon, authenticated;
grant select on public.personal_pdf_reviews to authenticated;
grant select, insert on public.personal_pdf_reviews to service_role;

create policy personal_pdf_reviews_read on public.personal_pdf_reviews for select to authenticated
using (
  exists (
    select 1 from public.personal_courses c
    where c.id = course_id and c.owner_id = (select auth.uid())
  )
);

create function public.confirm_personal_pdf_topics(
  p_course_id uuid, p_topics jsonb, p_acknowledge_text_issues boolean
)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  review public.personal_pdf_reviews%rowtype;
  item jsonb;
  first_page integer;
  last_page integer;
  next_page integer := 1;
  title text;
  canonical jsonb := '[]';
begin
  if auth.uid() is null or not public.has_personal_course_pilot_access() then
    return false;
  end if;

  select r.* into review
  from public.personal_pdf_reviews r join public.personal_courses c on c.id = r.course_id
  where r.course_id = p_course_id and c.owner_id = auth.uid()
  for update of r;

  if not found or review.status = 'failed'
     or (cardinality(review.flagged_pages) > 0 and p_acknowledge_text_issues is distinct from true)
     or jsonb_typeof(p_topics) is distinct from 'array' then
    return false;
  end if;
  if jsonb_array_length(p_topics) not between 1 and review.page_count then
    return false;
  end if;

  for item in select value from jsonb_array_elements(p_topics) loop
    if jsonb_typeof(item->'title') is distinct from 'string'
       or jsonb_typeof(item->'firstPage') is distinct from 'number'
       or jsonb_typeof(item->'lastPage') is distinct from 'number'
       or item->>'firstPage' !~ '^[1-9][0-9]{0,2}$'
       or item->>'lastPage' !~ '^[1-9][0-9]{0,2}$' then
      return false;
    end if;
    title := btrim(item->>'title');
    first_page := (item->>'firstPage')::integer;
    last_page := (item->>'lastPage')::integer;
    if length(title) not between 1 and 160 or title ~ '[[:cntrl:]]'
       or first_page <> next_page or last_page not between first_page and review.page_count then
      return false;
    end if;
    canonical := canonical || jsonb_build_array(jsonb_build_object(
      'title', title, 'firstPage', first_page, 'lastPage', last_page
    ));
    next_page := last_page + 1;
  end loop;

  if next_page <> review.page_count + 1 then
    return false;
  end if;
  if review.status = 'confirmed' then
    return review.confirmed_topics = canonical;
  end if;
  update public.personal_pdf_reviews set status = 'confirmed', confirmed_topics = canonical
  where course_id = p_course_id;
  return true;
end;
$$;
revoke all on function public.confirm_personal_pdf_topics(uuid,jsonb,boolean) from public, anon;
grant execute on function public.confirm_personal_pdf_topics(uuid,jsonb,boolean) to authenticated;
