from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import func, select

from app.core.models import Chunk, Conversation, Document, Message, QuizQuestion
from tests.courses import add_course
from tests.fakes import FakeEmbedder, vector_pointing_at


def add_document(
    session,
    user_id: UUID,
    chunks: list[tuple[dict, str]],
    title: str = "Biology notes.pdf",
    file_type: str = "pdf",
    index_status: str | None = "ready",
) -> UUID:
    document_id = uuid4()
    session.add(
        Document(
            id=document_id,
            user_id=user_id,
            course_id=add_course(session, user_id),
            title=title,
            display_name=title,
            file_type=file_type,
            file_size=10,
            storage_key=str(document_id),
            upload_status="available",
            index_status=index_status,
        )
    )
    session.flush()
    replace_chunks(session, document_id, chunks)
    return document_id


def replace_chunks(session, document_id: UUID, chunks: list[tuple[dict, str]]) -> None:
    session.query(Chunk).where(Chunk.document_id == document_id).delete()
    for index, (location, text) in enumerate(chunks):
        session.add(
            Chunk(
                document_id=document_id,
                chunk_index=index,
                text=text,
                embedding=vector_pointing_at(0),
                embedding_model=FakeEmbedder.model_name,
                location=location,
            )
        )
    session.commit()


def book_chunks(pages: int, chunks_per_page: int = 2, characters: int = 1_200) -> list[tuple[dict, str]]:
    chunks = []
    for page in range(1, pages + 1):
        for number in range(chunks_per_page):
            text = f"Page {page} part {number}. ".ljust(characters, "x")
            chunks.append(({"kind": "pdf", "page": page}, text))
    return chunks


def slide_chunks(slides: int, characters: int = 100) -> list[tuple[dict, str]]:
    return [
        ({"kind": "slide", "slide": slide}, f"Slide {slide}. ".ljust(characters, "x")) for slide in range(1, slides + 1)
    ]


SHORT_QUESTION = {
    "decision": "ask",
    "kind": "short_answer",
    "question": "Why does a split keep a B-tree balanced?",
    "correct_answer": None,
    "wrong_answers": [],
    "explanation": None,
    "source_id": None,
    "key_points": [
        {"text": "Splits keep it even", "source_id": "S1"},
        {"text": "The middle key moves up", "source_id": "S1"},
    ],
}
CHOICE_QUESTION = {
    "decision": "ask",
    "kind": "multiple_choice",
    "question": "Where does the middle key go in a split?",
    "correct_answer": "It moves up",
    "wrong_answers": ["It is deleted", "It stays", "It moves to the root"],
    "explanation": "The middle key goes to the parent node.",
    "source_id": "S1",
    "key_points": [],
}


def decide(decision: str) -> dict:
    return {**SHORT_QUESTION, "decision": decision, "kind": None, "question": None, "key_points": []}


LOCAL_MODEL = "qwen3:4b"


class Reader:
    def __init__(self, client, session, user_id, headers) -> None:
        self.client = client
        self.session = session
        self.user_id = user_id
        self.headers = headers
        self.document_id = add_document(session, user_id, book_chunks(20, chunks_per_page=1))

    def request(
        self,
        conversation_id: str | None = None,
        pages: dict | None = None,
        topic: str | None = None,
        prompt: str = "quiz me",
    ) -> str:
        pages = pages or {"start": None, "end": None}
        message = Message(
            conversation_id=UUID(conversation_id or self.add_conversation()),
            role="assistant",
            content="Here's a quiz.",
            status="completed",
            document_id=self.document_id,
            quiz_request={"start_page": pages["start"], "end_page": pages["end"], "topic": topic, "prompt": prompt},
        )
        self.session.add(message)
        self.session.commit()
        return str(message.id)

    def create(self, message_id: str, headers=None, model: str = LOCAL_MODEL):
        return self.client.put(f"/messages/{message_id}/quiz", json={"model": model}, headers=headers or self.headers)

    def start(self, model: str = LOCAL_MODEL, **request):
        return self.create(self.request(**request), model=model)

    def list(self, conversation_id: str, headers=None):
        return self.client.get(f"/conversations/{conversation_id}/quizzes", headers=headers or self.headers)

    def post(self, path: str, headers=None, **body):
        return self.client.post(path, json=body, headers=headers or self.headers)

    def next(self, quiz_id: str, headers=None):
        return self.post(f"/quizzes/{quiz_id}/questions", headers=headers, model=LOCAL_MODEL)

    def add_conversation(self, title: str = "Chat") -> str:
        conversation = Conversation(user_id=self.user_id, title=title)
        self.session.add(conversation)
        self.session.commit()
        return str(conversation.id)

    def close_question(self, quiz_id: str) -> None:
        question = self.session.scalar(
            select(QuizQuestion).where(QuizQuestion.quiz_id == UUID(quiz_id), QuizQuestion.status == "open")
        )
        question.status = "skipped"
        question.closed_at = datetime.now(UTC)
        self.session.commit()

    def count(self, model) -> int:
        return self.session.scalar(select(func.count()).select_from(model))
