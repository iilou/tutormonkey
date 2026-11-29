create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table public.documents (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    title text not null check (char_length(btrim(title)) between 1 and 255),
    file_type text not null check (file_type in ('pdf', 'text')),
    file_size bigint not null check (file_size > 0),
    storage_key text not null unique,
    upload_status text not null check (upload_status in ('pending', 'available', 'failed')),
    index_status text check (index_status in ('queued', 'processing', 'ready', 'failed')),
    index_error text,
    reading_position jsonb,
    created_at timestamptz not null default now()
);

create index documents_user_idx on public.documents (user_id, created_at desc);
create index documents_index_queue_idx on public.documents (created_at) where index_status = 'queued';

create table public.chunks (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    chunk_index integer not null check (chunk_index >= 0),
    text text not null,
    embedding extensions.vector(1024) not null,
    embedding_model text not null,
    location jsonb not null,
    unique (document_id, chunk_index)
);

create table public.conversations (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    title text not null check (char_length(btrim(title)) between 1 and 255),
    created_at timestamptz not null default now()
);

create index conversations_document_idx on public.conversations (document_id, created_at desc);

create table public.messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    role text not null check (role in ('user', 'assistant')),
    content text not null,
    status text not null check (status in ('completed', 'stopped', 'failed')),
    model text,
    reader_context jsonb,
    citations jsonb,
    created_at timestamptz not null default clock_timestamp()
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);

create table public.annotations (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    message_id uuid unique references public.messages (id) on delete set null,
    content text not null,
    sources jsonb not null default '[]',
    citations jsonb,
    created_at timestamptz not null default now()
);

create index annotations_document_idx on public.annotations (document_id, created_at desc);

create table public.ai_usage (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    kind text not null check (kind in ('chat', 'embedding')),
    model text not null,
    input_tokens integer not null check (input_tokens >= 0),
    output_tokens integer not null check (output_tokens >= 0),
    cost numeric not null check (cost >= 0),
    created_at timestamptz not null default now()
);

create index ai_usage_daily_idx on public.ai_usage (kind, created_at);
create index ai_usage_user_daily_idx on public.ai_usage (user_id, kind, created_at);

alter table public.documents enable row level security;
alter table public.chunks enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.annotations enable row level security;
alter table public.ai_usage enable row level security;

revoke all on table
    public.documents,
    public.chunks,
    public.conversations,
    public.messages,
    public.annotations,
    public.ai_usage
from public, anon, authenticated, service_role;
