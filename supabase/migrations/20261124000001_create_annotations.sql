create table public.annotations (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    message_id uuid unique references public.messages (id) on delete set null,
    content text not null check (char_length(btrim(content)) > 0),
    sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
    created_at timestamptz not null default now()
);

create index annotations_document_history_idx
    on public.annotations (document_id, created_at desc, id desc);

alter table public.annotations enable row level security;
revoke all on table public.annotations from public, anon, authenticated, service_role;
