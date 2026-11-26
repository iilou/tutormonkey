create table public.ingestion_usage (
    usage_date date primary key,
    committed_cost numeric(24, 12) not null default 0 check (committed_cost >= 0)
);

alter table public.ingestion_usage enable row level security;
revoke all on table public.ingestion_usage from public, anon, authenticated, service_role;
