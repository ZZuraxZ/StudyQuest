create sequence public.personal_course_slot_seq as integer start with 6;
alter sequence public.personal_course_slot_seq owned by public.personal_courses.slot;
alter table public.personal_courses drop constraint personal_courses_slot_check;
alter table public.personal_courses alter column slot set default nextval('public.personal_course_slot_seq');
grant usage on sequence public.personal_course_slot_seq to authenticated, service_role;
grant delete on public.personal_courses to service_role;
