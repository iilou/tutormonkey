alter table public.messages
    add column quiz_request jsonb,
    add constraint messages_quiz_request_check check (quiz_request is null or role = 'assistant');

alter table public.quizzes
    add column message_id uuid,
    add column topic text,
    add column topic_chunk_indexes integer[];

update public.quizzes set message_id = gen_random_uuid();

insert into public.messages (conversation_id, role, content, status, document_id, created_at)
select conversation_id, 'user', coalesce(prompt, 'Quiz me'), 'completed', document_id,
    created_at - interval '1 millisecond'
from public.quizzes;

insert into public.messages
    (id, conversation_id, role, content, status, model, scope, document_id, quiz_request, created_at)
select
    quizzes.message_id,
    quizzes.conversation_id,
    'assistant',
    case
        when quizzes.start_page is null then 'Here''s a quiz on the whole document.'
        when quizzes.start_page = quizzes.end_page then format('Here''s a quiz on page %s.', quizzes.start_page)
        else format('Here''s a quiz on pages %s–%s.', quizzes.start_page, quizzes.end_page)
    end,
    'completed',
    (select model from public.quiz_questions where quiz_id = quizzes.id and position = 0),
    'document',
    quizzes.document_id,
    jsonb_build_object(
        'start_page', quizzes.start_page,
        'end_page', quizzes.end_page,
        'topic', null,
        'prompt', coalesce(quizzes.prompt, 'Quiz me')
    ),
    quizzes.created_at
from public.quizzes;

drop index public.quizzes_active_key;

update public.quizzes set ended_at = null;

alter table public.quizzes rename column ended_at to exhausted_at;

alter table public.quizzes
    alter column message_id set not null,
    add constraint quizzes_message_key unique (message_id),
    add constraint quizzes_message_fkey foreign key (message_id) references public.messages (id) on delete cascade,
    add constraint quizzes_topic_check check ((topic is null) = (topic_chunk_indexes is null));
