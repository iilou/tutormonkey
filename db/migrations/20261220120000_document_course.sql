drop table public.course_documents;

update public.documents set current_course_id = null;

alter table public.documents rename column current_course_id to course_id;

alter table public.documents rename constraint documents_current_course_id_fkey to documents_course_id_fkey;

create index documents_course_idx on public.documents (course_id);
