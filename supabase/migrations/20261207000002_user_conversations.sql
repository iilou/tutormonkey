alter table public.conversations
    add column user_id uuid references auth.users (id) on delete cascade;

update public.conversations
set user_id = documents.user_id
from public.documents
where documents.id = conversations.document_id;

update public.messages
set reader_context = (
    select jsonb_agg(
        items.passage || jsonb_build_object('document_id', conversations.document_id)
        order by items.position
    )
    from jsonb_array_elements(messages.reader_context) with ordinality as items (passage, position)
)
from public.conversations
where conversations.id = messages.conversation_id
    and jsonb_typeof(messages.reader_context) = 'array'
    and jsonb_array_length(messages.reader_context) > 0;

alter table public.conversations
    alter column user_id set not null,
    drop column document_id;

create index conversations_user_idx on public.conversations (user_id, created_at desc);

alter table public.annotations
    drop constraint annotations_message_id_key,
    add constraint annotations_message_document_key unique (message_id, document_id);
