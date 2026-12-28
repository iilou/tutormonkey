alter table public.courses add column is_unsorted boolean not null default false;

drop index public.courses_user_name_key;
create unique index courses_user_name_key on public.courses (user_id, lower(name)) where not is_unsorted;
create unique index courses_unsorted_key on public.courses (user_id) where is_unsorted;

insert into public.courses (user_id, name, is_unsorted)
select distinct user_id, 'Unsorted', true
from public.documents
where course_id is null;

update public.documents
set course_id = courses.id
from public.courses
where documents.course_id is null
    and courses.user_id = documents.user_id
    and courses.is_unsorted;

delete from public.courses
where not is_unsorted
    and not exists (select 1 from public.documents where documents.course_id = courses.id);

alter table public.documents
    alter column course_id set not null,
    drop constraint documents_course_id_fkey,
    add constraint documents_course_id_fkey foreign key (course_id) references public.courses (id);
