alter table public.annotations rename to notes;
alter table public.citations rename column annotation_id to note_id;

alter table public.notes rename constraint annotations_pkey to notes_pkey;
alter table public.notes rename constraint annotations_document_id_fkey to notes_document_id_fkey;
alter table public.notes rename constraint annotations_message_id_fkey to notes_message_id_fkey;
alter table public.notes rename constraint annotations_message_key to notes_message_key;
alter table public.notes rename constraint annotations_title_check to notes_title_check;
alter table public.notes rename constraint annotations_page_check to notes_page_check;
alter index public.annotations_document_idx rename to notes_document_idx;

alter table public.citations rename constraint citations_annotation_id_fkey to citations_note_id_fkey;
alter table public.citations rename constraint citations_annotation_id_position_key to citations_note_id_position_key;
