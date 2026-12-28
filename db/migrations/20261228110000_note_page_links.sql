create table public.note_page_links (
    id uuid primary key default gen_random_uuid(),
    note_id uuid not null references public.notes (id) on delete cascade,
    document_id uuid not null references public.documents (id) on delete cascade,
    location jsonb not null,
    position integer not null,
    constraint note_page_links_page_key unique (note_id, document_id, location)
);

create index note_page_links_document_idx on public.note_page_links (document_id);
