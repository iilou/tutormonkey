create table public.citations (
    id uuid primary key default gen_random_uuid(),
    message_id uuid references public.messages (id) on delete cascade,
    annotation_id uuid references public.annotations (id) on delete cascade,
    document_id uuid references public.documents (id) on delete set null,
    position integer not null check (position >= 0),
    source_id text not null,
    location jsonb not null,
    check (num_nonnulls(message_id, annotation_id) = 1),
    unique (message_id, position),
    unique (annotation_id, position)
);

create index citations_document_idx on public.citations (document_id);

insert into public.citations (message_id, document_id, position, source_id, location)
select
    cited.message_id,
    documents.id,
    cited.position - 1,
    cited.citation ->> 'source_id',
    cited.citation -> 'location'
from (
    select messages.id as message_id, items.citation, items.position
    from public.messages
    cross join lateral jsonb_array_elements(
        case when jsonb_typeof(messages.citations) = 'array' then messages.citations else '[]'::jsonb end
    ) with ordinality as items (citation, position)
) as cited
left join public.documents on documents.id::text = cited.citation ->> 'document_id';

insert into public.citations (annotation_id, document_id, position, source_id, location)
select
    cited.annotation_id,
    documents.id,
    cited.position - 1,
    cited.citation ->> 'source_id',
    cited.citation -> 'location'
from (
    select annotations.id as annotation_id, items.citation, items.position
    from public.annotations
    cross join lateral jsonb_array_elements(
        case when jsonb_typeof(annotations.citations) = 'array' then annotations.citations else '[]'::jsonb end
    ) with ordinality as items (citation, position)
) as cited
left join public.documents on documents.id::text = cited.citation ->> 'document_id';

alter table public.messages drop column citations;
alter table public.annotations drop column citations;

alter table public.citations enable row level security;

revoke all on table public.citations from public, anon, authenticated, service_role;
