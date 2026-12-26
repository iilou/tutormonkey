from langfuse import get_client, observe
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.core.ai.budget import estimate_tokens
from app.core.ai.chat.base import ChatFinished, ChatRequest
from app.core.models import Citation, Message
from app.core.schemas import CitationOut, QuizRequest
from app.core.usage import record_usage
from app.features.chat.conversation import NewChat
from app.features.chat.prompt import find_cited_sources


@observe(name="save-reply", capture_input=False, capture_output=False)
def save_reply(
    db: Session,
    chat: NewChat,
    request: ChatRequest,
    content: str,
    status: str,
    finished: ChatFinished | None,
    sources: list[CitationOut],
    quiz_request: QuizRequest | None = None,
) -> tuple[Message, list[CitationOut]]:
    kept_reply = find_reply_to_keep(db, chat, status)
    if kept_reply is not None:
        record_reply_usage(db, chat, request, content, finished)
        db.commit()
        get_client().update_current_span(output={"status": status})
        return kept_reply, []

    cited = find_cited_sources(content, sources)
    reply = add_reply(db, chat, content, status, request.prompt_version, quiz_request)
    for position, source in enumerate(cited):
        citation = Citation(
            message_id=reply.id,
            document_id=source.document_id,
            position=position,
            source_id=source.source_id,
            location=source.location.model_dump(),
        )
        db.add(citation)

    record_reply_usage(db, chat, request, content, finished)
    db.commit()

    get_client().update_current_span(output={"status": status})
    return reply, cited


def find_reply_to_keep(db: Session, chat: NewChat, status: str) -> Message | None:
    if chat.replaced_reply_id is None or status == "completed":
        return None
    replaced = db.get(Message, chat.replaced_reply_id)
    if replaced is None or not replaced.content.strip():
        return None
    return replaced


def record_reply_usage(
    db: Session,
    chat: NewChat,
    request: ChatRequest,
    content: str,
    finished: ChatFinished | None,
) -> None:
    input_tokens, output_tokens = count_tokens(request, content, finished)
    record_usage(
        db,
        user_id=chat.user_id,
        kind="chat",
        model=chat.model.id,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        cost=chat.model.cost(input_tokens, output_tokens),
    )


def save_quiz_intro(db: Session, chat: NewChat, content: str, quiz_request: QuizRequest | None) -> Message:
    reply = add_reply(db, chat, content, "completed", None, quiz_request)
    db.commit()
    return reply


def add_reply(
    db: Session,
    chat: NewChat,
    content: str,
    status: str,
    prompt_version: str | None,
    quiz_request: QuizRequest | None,
) -> Message:
    if chat.replaced_reply_id is not None:
        db.execute(delete(Message).where(Message.id == chat.replaced_reply_id))
    reply = Message(
        conversation_id=chat.conversation_id,
        role="assistant",
        content=content,
        status=status,
        model=chat.model.id,
        prompt_version=prompt_version,
        scope=chat.scope.name,
        reader_context=chat.stored_context,
        document_id=chat.document_id,
        page=chat.page,
        quiz_request=quiz_request.model_dump() if quiz_request else None,
    )
    db.add(reply)
    db.flush()
    return reply


def count_tokens(request: ChatRequest, content: str, finished: ChatFinished | None) -> tuple[int, int]:
    if finished is not None:
        return finished.input_tokens, finished.output_tokens
    prompt_text = request.instructions + "".join(message.content for message in request.messages)
    return estimate_tokens(prompt_text), estimate_tokens(content)
