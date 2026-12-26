from langfuse import get_client, observe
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
    db.commit()

    get_client().update_current_span(output={"status": status})
    return reply, cited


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
