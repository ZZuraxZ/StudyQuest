create function public.save_personal_pdf_draft(
  p_course_id uuid, p_sha text, p_pages integer, p_flagged integer[], p_topics jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  first_page integer;
  last_page integer;
  next_page integer := 1;
  caller_id uuid := auth.uid();
begin
  if caller_id is null or not public.has_personal_course_pilot_access()
     or p_sha is null or p_sha !~ '^[a-f0-9]{64}$'
     or p_pages is null or p_pages not between 1 and 300
     or p_flagged is null or cardinality(p_flagged) > p_pages
     or exists (select 1 from unnest(p_flagged) as page where page is null or page not between 1 and p_pages)
     or jsonb_typeof(p_topics) is distinct from 'array'
     or octet_length(p_topics::text) > 240000 then
    return false;
  end if;
  if not exists (
    select 1 from public.personal_courses c join storage.objects o
      on o.bucket_id = 'studyquest-personal-notes'
      and o.name = caller_id::text || '/' || c.id::text || '/original.pdf'
    where c.id = p_course_id and c.owner_id = caller_id
  ) then return false; end if;

  if jsonb_array_length(p_topics) not between 1 and p_pages then return false; end if;
  for item in select value from jsonb_array_elements(p_topics) loop
    if jsonb_typeof(item->'title') is distinct from 'string'
       or char_length(btrim(item->>'title')) not between 1 and 160
       or item->>'title' ~ '[[:cntrl:]]'
       or jsonb_typeof(item->'firstPage') is distinct from 'number'
       or jsonb_typeof(item->'lastPage') is distinct from 'number'
       or item->>'firstPage' !~ '^[1-9][0-9]{0,2}$'
       or item->>'lastPage' !~ '^[1-9][0-9]{0,2}$' then
      return false;
    end if;
    first_page := (item->>'firstPage')::integer;
    last_page := (item->>'lastPage')::integer;
    if first_page <> next_page or last_page not between first_page and p_pages then return false; end if;
    next_page := last_page + 1;
  end loop;
  if next_page <> p_pages + 1 then return false; end if;

  insert into public.personal_pdf_reviews(course_id, source_sha256, status, page_count, flagged_pages, draft_topics)
  values (p_course_id, p_sha, 'needs_review', p_pages,
    array(select distinct page from unnest(p_flagged) as page order by page), p_topics)
  on conflict (course_id) do nothing;
  return exists (
    select 1 from public.personal_pdf_reviews r
    where r.course_id = p_course_id and r.source_sha256 = p_sha and r.status in ('needs_review', 'confirmed')
  );
end;
$$;
revoke all on function public.save_personal_pdf_draft(uuid,text,integer,integer[],jsonb) from public, anon;
grant execute on function public.save_personal_pdf_draft(uuid,text,integer,integer[],jsonb) to authenticated;
