alter table public.chunks
    add column search_vector tsvector generated always as (to_tsvector('english', text)) stored;

create index chunks_search_idx on public.chunks using gin (search_vector);

alter table public.ai_usage drop constraint ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check check (kind in ('chat', 'embedding', 'rerank'));
