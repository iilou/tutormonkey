create table public.daily_usage (
    user_id uuid not null references auth.users (id) on delete restrict,
    usage_date date not null,
    reserved_cost numeric(24, 12) not null default 0 check (reserved_cost >= 0),
    spent_cost numeric(24, 12) not null default 0 check (spent_cost >= 0),
    updated_at timestamptz not null default now(),
    primary key (user_id, usage_date)
);

create table public.ai_requests (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete restrict,
    message_id uuid unique references public.messages (id) on delete set null,
    idempotency_key uuid not null,
    usage_date date not null,
    provider text not null,
    model text not null,
    prompt_version text not null,
    input_usd_per_million numeric(12, 6) not null check (input_usd_per_million >= 0),
    output_usd_per_million numeric(12, 6) not null check (output_usd_per_million >= 0),
    input_tokens bigint check (input_tokens >= 0),
    output_tokens bigint check (output_tokens >= 0),
    reserved_cost numeric(24, 12) not null check (reserved_cost > 0),
    charged_cost numeric(24, 12) check (charged_cost >= 0),
    cost_basis text check (cost_basis in ('not_dispatched', 'reserved_estimate', 'reported')),
    status text not null check (
        status in ('reserved', 'running', 'completed', 'failed', 'cancelled', 'interrupted')
    ),
    created_at timestamptz not null,
    expires_at timestamptz not null,
    completed_at timestamptz,
    unique (user_id, idempotency_key),
    check ((status in ('reserved', 'running')) = (completed_at is null)),
    check ((completed_at is null) = (charged_cost is null)),
    check ((charged_cost is null) = (cost_basis is null)),
    check ((coalesce(cost_basis = 'reported', false)) = (input_tokens is not null)),
    check ((input_tokens is null) = (output_tokens is null)),
    check (cost_basis <> 'reserved_estimate' or charged_cost = reserved_cost),
    check (cost_basis <> 'not_dispatched' or charged_cost = 0)
);

create index ai_requests_expiration_idx on public.ai_requests (expires_at, id)
    where status in ('reserved', 'running');

alter table public.daily_usage enable row level security;
alter table public.ai_requests enable row level security;
revoke all on table public.daily_usage, public.ai_requests from public, anon, authenticated, service_role;
