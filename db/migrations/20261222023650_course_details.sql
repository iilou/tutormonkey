alter table public.courses
    add column description text not null default '' check (char_length(description) <= 500);

alter table public.documents add column course_position integer;

create collation public.natural_name (provider = icu, locale = 'en-u-kn-true-ks-level2', deterministic = false);

update public.documents
set course_position = ordered.position
from (
    select
        id,
        row_number() over (partition by course_id order by display_name collate public.natural_name, id) - 1 as position
    from public.documents
    where course_id is not null
) as ordered
where documents.id = ordered.id;

drop collation public.natural_name;
