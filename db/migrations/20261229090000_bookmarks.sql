create table public.bookmarks (
    document_id uuid primary key references public.documents (id) on delete cascade,
    page integer not null check (page >= 1),
    page_offset double precision not null check (page_offset between -1 and 1)
);
