create table public.conversations (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    title text not null check (char_length(btrim(title)) between 1 and 255),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index conversations_document_history_idx
    on public.conversations (document_id, updated_at desc, id desc);

create table public.messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    sequence_number bigint generated always as identity,
    role text not null check (role in ('user', 'assistant')),
    content text not null,
    selected_context jsonb,
    citations jsonb,
    status text not null check (
        (role = 'user' and status = 'completed') or
        (role = 'assistant' and status in ('pending', 'streaming', 'completed', 'failed', 'cancelled'))
    ),
    created_at timestamptz not null default now(),
    unique (conversation_id, sequence_number)
);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
revoke all on table public.conversations, public.messages from public, anon, authenticated, service_role;
revoke all on sequence public.messages_sequence_number_seq from public, anon, authenticated, service_role;
