create table public.document_sections (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    parent_id uuid references public.document_sections (id) on delete cascade,
    level smallint not null check (level between 1 and 3),
    title text not null,
    start_page integer not null check (start_page >= 1),
    end_page integer not null,
    position integer not null check (position >= 0),
    constraint document_sections_pages_check check (end_page >= start_page),
    unique (document_id, position)
);

alter table public.documents
    add column toc_status text check (toc_status in ('accepted', 'rejected', 'missing', 'error'));
