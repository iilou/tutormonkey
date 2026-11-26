alter table public.messages add column evidence_document_ids uuid[] not null default '{}';
alter table public.annotations add column evidence_document_ids uuid[] not null default '{}';

create index messages_evidence_document_ids_idx on public.messages using gin (evidence_document_ids);
create index annotations_evidence_document_ids_idx on public.annotations using gin (evidence_document_ids);
