alter table public.notes
    add column parent_id uuid,
    add column position integer not null default 0;

update public.notes
set position = ordered.position
from (
    select id, row_number() over (partition by course_id order by created_at desc, id) - 1 as position
    from public.notes
) as ordered
where ordered.id = notes.id;

alter table public.notes
    add constraint notes_id_course_key unique (id, course_id),
    add constraint notes_parent_fkey foreign key (parent_id, course_id)
        references public.notes (id, course_id) on delete cascade deferrable initially deferred,
    add constraint notes_parent_check check (parent_id <> id);

drop index public.notes_course_idx;
create index notes_course_idx on public.notes (course_id, position);
create index notes_parent_idx on public.notes (parent_id);
