alter table public.profiles
    add column llm_credit numeric not null default 1.40,
    add column embedding_credit numeric not null default 1.40;

create function public.refill_credits()
returns void
language sql
set search_path = ''
as $$
    update public.profiles
    set llm_credit = least(llm_credit + 0.20, 1.40),
        embedding_credit = least(embedding_credit + 0.20, 1.40)
$$;

revoke all on function public.refill_credits() from public, anon, authenticated, service_role;

do $$
begin
    if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
        create extension if not exists pg_cron with schema pg_catalog;
        perform cron.schedule('refill-credits', '0 0 * * *', 'select public.refill_credits()');
    end if;
end
$$;
