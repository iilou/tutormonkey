create table public.courses (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    name text not null,
    created_at timestamptz not null default now()
);

create unique index courses_user_name_key on public.courses (user_id, lower(name));

create table public.course_documents (
    course_id uuid not null references public.courses (id) on delete cascade,
    document_id uuid not null references public.documents (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (course_id, document_id)
);

create index course_documents_document_idx on public.course_documents (document_id);

alter table public.courses enable row level security;
alter table public.course_documents enable row level security;
