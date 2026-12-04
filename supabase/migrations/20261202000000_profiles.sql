create table public.profiles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    username text unique check (username ~ '^[a-z0-9_]{3,24}$'),
    created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

revoke all on table public.profiles from public, anon, authenticated, service_role;
grant select on table public.profiles to service_role;

create function public.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (user_id, username)
    values (new.id, lower(new.raw_user_meta_data ->> 'username'));
    return new;
end;
$$;

revoke all on function public.create_profile() from public, anon, authenticated, service_role;

create trigger create_profile_after_signup
    after insert on auth.users
    for each row execute function public.create_profile();

insert into public.profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;

create function public.email_for_username(target_username text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
    select users.email
    from public.profiles
    join auth.users on users.id = profiles.user_id
    where profiles.username = lower(target_username)
$$;

revoke all on function public.email_for_username(text) from public, anon, authenticated;
grant execute on function public.email_for_username(text) to service_role;
