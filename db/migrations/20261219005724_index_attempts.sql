alter table public.documents
    add column index_updated_at timestamptz,
    add column index_attempts integer not null default 0;

update public.documents set index_updated_at = created_at where index_status is not null;

create function public.set_index_updated_at() returns trigger
language plpgsql
as $$
begin
    new.index_updated_at = now();
    return new;
end;
$$;

create trigger documents_index_updated_at
before insert or update of index_status on public.documents
for each row execute function public.set_index_updated_at();

drop index public.documents_index_queue_idx;

create index documents_unfinished_index_idx on public.documents (index_updated_at)
where index_status in ('queued', 'processing');
