create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table public.document_indexes (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents (id) on delete cascade,
    version integer not null check (version > 0),
    embedding_model text,
    chunking_config jsonb not null default '{}' check (jsonb_typeof(chunking_config) = 'object'),
    status text not null default 'pending' check (status in ('pending', 'ready', 'failed')),
    created_at timestamptz not null default now(),
    unique (document_id, version),
    unique (document_id, id)
);

alter table public.documents add column active_index_id uuid;
alter table public.documents add constraint documents_active_index_fk
    foreign key (id, active_index_id) references public.document_indexes (document_id, id);

create table public.document_chunks (
    id uuid primary key default gen_random_uuid(),
    index_id uuid not null references public.document_indexes (id) on delete cascade,
    chunk_index integer not null check (chunk_index >= 0),
    content text not null check (length(content) > 0),
    embedding extensions.vector not null,
    source_location jsonb not null check (jsonb_typeof(source_location) = 'object'),
    unique (index_id, chunk_index)
);

create table public.ingestion_jobs (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null,
    index_id uuid not null unique,
    status text not null default 'pending' check (status in ('pending', 'processing', 'ready', 'failed')),
    attempts integer not null default 0 check (attempts >= 0),
    next_dispatch_at timestamptz not null default now(),
    lease_expires_at timestamptz,
    error_code text,
    created_at timestamptz not null default now(),
    started_at timestamptz,
    completed_at timestamptz,
    check ((status = 'processing') = (lease_expires_at is not null)),
    foreign key (document_id, index_id) references public.document_indexes (document_id, id) on delete cascade
);

create index ingestion_jobs_pending_idx on public.ingestion_jobs (next_dispatch_at, id) where status = 'pending';
create index ingestion_jobs_lease_idx on public.ingestion_jobs (lease_expires_at, id) where status = 'processing';
create index ingestion_jobs_document_idx on public.ingestion_jobs (document_id);

alter table public.document_indexes enable row level security;
alter table public.document_chunks enable row level security;
alter table public.ingestion_jobs enable row level security;
revoke all on table public.document_indexes, public.document_chunks, public.ingestion_jobs
    from public, anon, authenticated, service_role;
