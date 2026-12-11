alter table public.documents drop constraint documents_file_type_check;
alter table public.documents add constraint documents_file_type_check
    check (file_type in ('pdf', 'text', 'slides'));
