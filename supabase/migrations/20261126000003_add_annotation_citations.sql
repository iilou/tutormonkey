alter table public.annotations add column citations jsonb
    check (citations is null or jsonb_typeof(citations) = 'array');
