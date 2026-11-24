create table public.documents (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete restrict,
    title text not null check (length(btrim(title)) > 0),
    file_type text not null check (file_type in ('pdf', 'text')),
    file_size bigint not null check (file_size >= 0),
    storage_key text not null unique check (length(btrim(storage_key)) > 0),
    upload_status text not null default 'pending'
        check (upload_status in ('pending', 'available', 'failed', 'deleting')),
    reading_position jsonb check (jsonb_typeof(reading_position) = 'object'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index documents_user_id_idx on public.documents (user_id);

create function public.set_document_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at := pg_catalog.now();
    return new;
end;
$$;

create trigger set_document_updated_at
before update on public.documents
for each row execute function public.set_document_updated_at();

alter table public.documents enable row level security;
revoke all on table public.documents from public, anon, authenticated, service_role;
revoke all on function public.set_document_updated_at() from public, anon, authenticated, service_role;
