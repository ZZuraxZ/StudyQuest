-- Cover the complete version/course/topic foreign key.
create index lesson_attempts_version_topic_idx on public.lesson_attempts(lesson_version_id,course_id,topic_id);
drop index public.lesson_attempts_version_idx;
