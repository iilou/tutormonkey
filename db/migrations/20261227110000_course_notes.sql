alter table public.notes add column course_id uuid;

update public.notes
set course_id = documents.course_id
from public.documents
where documents.id = notes.document_id;

alter table public.notes
    alter column course_id set not null,
    add constraint notes_course_id_fkey foreign key (course_id) references public.courses (id) on delete cascade,
    drop column document_id,
    drop column page;

create index notes_course_idx on public.notes (course_id, created_at desc);
