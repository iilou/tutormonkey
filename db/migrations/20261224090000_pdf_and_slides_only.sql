delete from public.citations where location ->> 'kind' = 'text';

delete from public.documents where file_type = 'text';

alter table public.documents drop constraint documents_file_type_check;

alter table public.documents
    add constraint documents_file_type_check check (file_type in ('pdf', 'slides'));
