drop function if exists public.create_profile() cascade;
drop function if exists public.email_for_username(text);

alter table public.documents drop constraint if exists documents_user_id_fkey;
alter table public.ai_usage drop constraint if exists ai_usage_user_id_fkey;
alter table public.conversations drop constraint if exists conversations_user_id_fkey;
alter table public.courses drop constraint if exists courses_user_id_fkey;
alter table public.profiles drop constraint if exists profiles_user_id_fkey;

alter table public.ai_usage disable row level security;
alter table public.annotations disable row level security;
alter table public.chunks disable row level security;
alter table public.citations disable row level security;
alter table public.conversations disable row level security;
alter table public.course_documents disable row level security;
alter table public.courses disable row level security;
alter table public.documents disable row level security;
alter table public.messages disable row level security;
alter table public.profiles disable row level security;

alter table public.profiles
    add constraint profiles_user_id_fkey
    foreign key (user_id) references neon_auth."user" (id) on delete cascade;
