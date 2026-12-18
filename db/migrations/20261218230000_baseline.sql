create extension if not exists vector;

create table public.documents (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    title text not null check (char_length(btrim(title)) between 1 and 255),
    display_name text not null,
    file_type text not null,
    file_size bigint not null check (file_size > 0),
    storage_key text not null unique,
    upload_status text not null check (upload_status in ('pending', 'available', 'failed')),
    index_status text check (index_status in ('queued', 'processing', 'ready', 'failed')),
    index_error text,
    current_course_id uuid,
    created_at timestamptz not null default now(),
    constraint documents_display_name_check check (char_length(btrim(display_name)) between 1 and 255),
    constraint documents_file_type_check check (file_type in ('pdf', 'text', 'slides'))
);

create index documents_user_idx on public.documents (user_id, created_at desc);
create index documents_index_queue_idx on public.documents (created_at) where index_status = 'queued';

create table public.chunks (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    chunk_index integer not null check (chunk_index >= 0),
    text text not null,
    embedding vector(1024) not null,
    embedding_model text not null,
    location jsonb not null,
    search_vector tsvector generated always as (to_tsvector('english', text)) stored,
    unique (document_id, chunk_index)
);

create index chunks_search_idx on public.chunks using gin (search_vector);

create table public.courses (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    name text not null,
    created_at timestamptz not null default now()
);

create unique index courses_user_name_key on public.courses (user_id, lower(name));

alter table public.documents
    add constraint documents_current_course_id_fkey
    foreign key (current_course_id) references public.courses (id) on delete set null;

create table public.course_documents (
    course_id uuid not null references public.courses (id) on delete cascade,
    document_id uuid not null references public.documents (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (course_id, document_id)
);

create index course_documents_document_idx on public.course_documents (document_id);

create table public.conversations (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    title text not null check (char_length(btrim(title)) between 1 and 255),
    created_at timestamptz not null default now()
);

create index conversations_user_idx on public.conversations (user_id, created_at desc);

create table public.messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    role text not null check (role in ('user', 'assistant')),
    content text not null,
    status text not null check (status in ('completed', 'stopped', 'failed')),
    model text,
    prompt_version text,
    scope text check (scope in ('global', 'document', 'course', 'none')),
    reader_context jsonb,
    created_at timestamptz not null default clock_timestamp()
);

create index messages_conversation_idx on public.messages (conversation_id, created_at);

create table public.annotations (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    message_id uuid references public.messages (id) on delete set null,
    content text not null,
    sources jsonb not null default '[]',
    created_at timestamptz not null default now(),
    constraint annotations_message_document_key unique (message_id, document_id)
);

create index annotations_document_idx on public.annotations (document_id, created_at desc);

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

create table public.ai_usage (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    kind text not null,
    model text not null,
    input_tokens integer not null check (input_tokens >= 0),
    output_tokens integer not null check (output_tokens >= 0),
    cost numeric not null check (cost >= 0),
    created_at timestamptz not null default now(),
    constraint ai_usage_kind_check check (kind in ('chat', 'embedding', 'rerank'))
);

create index ai_usage_daily_idx on public.ai_usage (kind, created_at);
create index ai_usage_user_daily_idx on public.ai_usage (user_id, kind, created_at);

create table public.profiles (
    user_id uuid primary key,
    username text unique check (username ~ '^[a-z0-9_]{3,24}$'),
    avatar_key text,
    llm_credit numeric not null default 1.40,
    embedding_credit numeric not null default 1.40,
    created_at timestamptz not null default now(),
    constraint profiles_user_id_fkey foreign key (user_id) references neon_auth."user" (id) on delete cascade
);

create function public.refill_credits()
returns void
language sql
set search_path = ''
as $$
    update public.profiles
    set llm_credit = least(llm_credit + 0.20, 1.40),
        embedding_credit = least(embedding_credit + 0.20, 1.40)
$$;

revoke all on function public.refill_credits() from public;

do $$
begin
    if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
        create extension if not exists pg_cron with schema pg_catalog;
        perform cron.schedule('refill-credits', '0 0 * * *', 'select public.refill_credits()');
    end if;
end
$$;
