alter table public.personal_courses
  add column tag text not null default 'Без тега'
    check (tag = btrim(tag) and char_length(tag) between 1 and 48 and tag !~ '[[:cntrl:]]');

grant insert (tag) on public.personal_courses to authenticated;
