create table public.quizzes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    document_id uuid not null references public.documents (id) on delete cascade,
    prompt text,
    start_page integer check (start_page >= 1),
    end_page integer,
    used_chunk_indexes integer[] not null default '{}',
    created_at timestamptz not null default clock_timestamp(),
    ended_at timestamptz,
    constraint quizzes_pages_check check (
        num_nonnulls(start_page, end_page) = 0
        or (num_nonnulls(start_page, end_page) = 2 and end_page >= start_page)
    )
);

create index quizzes_conversation_idx on public.quizzes (conversation_id, created_at);
create index quizzes_document_idx on public.quizzes (document_id);
create unique index quizzes_active_key on public.quizzes (conversation_id) where ended_at is null;

create table public.quiz_questions (
    id uuid primary key default gen_random_uuid(),
    quiz_id uuid not null references public.quizzes (id) on delete cascade,
    user_id uuid not null,
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    document_id uuid not null references public.documents (id) on delete cascade,
    position integer not null check (position >= 0),
    kind text not null check (kind in ('multiple_choice', 'short_answer')),
    question text not null,
    answer_key jsonb not null,
    passages jsonb not null check (jsonb_array_length(passages) >= 1),
    model text not null,
    prompt_version text not null,
    status text not null default 'open' check (status in ('open', 'answered', 'unknown', 'skipped')),
    answer text,
    feedback jsonb,
    verdict text check (verdict in ('correct', 'partial', 'incorrect')),
    grading_model text,
    grading_prompt_version text,
    created_at timestamptz not null default clock_timestamp(),
    closed_at timestamptz,
    constraint quiz_questions_closed_check check ((status = 'open') = (closed_at is null)),
    constraint quiz_questions_answer_check check ((status = 'answered') = (answer is not null)),
    constraint quiz_questions_graded_check check ((status in ('answered', 'unknown')) = (verdict is not null)),
    unique (quiz_id, position)
);

create index quiz_questions_conversation_idx on public.quiz_questions (conversation_id, created_at);
create index quiz_questions_document_idx on public.quiz_questions (document_id, created_at desc);
create unique index quiz_questions_open_key on public.quiz_questions (quiz_id) where status = 'open';
