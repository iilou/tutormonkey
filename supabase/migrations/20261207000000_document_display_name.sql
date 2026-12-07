alter table public.documents add column display_name text;

update public.documents set display_name = title;

alter table public.documents
    alter column display_name set not null,
    add constraint documents_display_name_check check (char_length(btrim(display_name)) between 1 and 255);
