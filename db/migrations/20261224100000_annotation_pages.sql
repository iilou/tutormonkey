alter table public.messages
    add column document_id uuid references public.documents (id) on delete set null,
    add column page integer check (page >= 1);

create index messages_document_idx on public.messages (document_id);

delete from public.annotations;

drop index public.annotations_document_idx;

alter table public.annotations
    drop constraint annotations_message_document_key,
    drop column sources,
    alter column created_at set default clock_timestamp(),
    add column title text not null check (char_length(btrim(title)) between 1 and 120),
    add column page integer not null check (page >= 1),
    add constraint annotations_message_key unique (message_id);

create index annotations_document_idx on public.annotations (document_id, page, created_at);
