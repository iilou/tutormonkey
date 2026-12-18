alter table public.messages
    add column scope text check (scope in ('global', 'document', 'course', 'none'));
