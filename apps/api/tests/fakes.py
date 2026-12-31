import json
from collections.abc import Callable
from dataclasses import replace
from decimal import Decimal
from random import Random
from types import SimpleNamespace
from uuid import UUID

from PIL import Image

from app.core.ai.chat.base import ChatFinished, ChatProviderError, ChatRequest, TextDelta
from app.core.ai.chat.models import CHAT_MODELS, ChatModel
from app.core.ai.embeddings.base import Embeddings
from app.core.ai.judges.base import JudgeError, JudgeReply, JudgeRequest
from app.core.ai.rerankers.base import RerankError, Reranking
from app.core.models import EMBEDDING_DIMENSIONS
from app.core.search.retrieval import RetrievalModels
from app.features.chat.ai import ChatAi
from app.features.indexing.ai import IndexingAi
from app.features.quizzes.ai import QuizAi

LOCAL_IMAGE_MODEL = replace(next(model for model in CHAT_MODELS if model.is_local), reads_images=True)


def vector_pointing_at(position: int) -> list[float]:
    vector = [0.0] * EMBEDDING_DIMENSIONS
    vector[position] = 1.0
    return vector


class FakeQueue:
    def __init__(self) -> None:
        self.sent: list[UUID] = []
        self.delays: list[tuple[str, int]] = []

    def send_index_job(self, document_id: UUID) -> None:
        self.sent.append(document_id)

    def delay_message(self, receipt_handle: str, seconds: int) -> None:
        self.delays.append((receipt_handle, seconds))


class FakeOcrEngine:
    def __init__(self, lines: list[str], boxes: list[tuple[int, int, int, int]] | None = None) -> None:
        self.lines = lines
        self.boxes = boxes
        self.pictures: list[Image.Image] = []

    def __call__(self, picture: Image.Image) -> SimpleNamespace:
        self.pictures.append(picture)
        if not self.lines:
            return SimpleNamespace(txts=None, boxes=None)
        boxes = self.boxes or [(10, 10 + 20 * row, 90, 20 + 20 * row) for row in range(len(self.lines))]
        corners = [[(left, top), (right, top), (right, bottom), (left, bottom)] for left, top, right, bottom in boxes]
        return SimpleNamespace(txts=tuple(self.lines), boxes=corners)


class FakeEmbedder:
    model_name = "fake-embedder"
    usd_per_million_tokens = Decimal(0)

    def __init__(self, query_position: int = 0) -> None:
        self.query_position = query_position
        self.queries: list[str] = []

    def embed_documents(self, texts: list[str]) -> Embeddings:
        vectors = [vector_pointing_at(index % EMBEDDING_DIMENSIONS) for index, _ in enumerate(texts)]
        return Embeddings(vectors=vectors, tokens=10 * len(texts))

    def embed_query(self, text: str) -> Embeddings:
        self.queries.append(text)
        return Embeddings(vectors=[vector_pointing_at(self.query_position)], tokens=5)


class FakeChatProvider:
    def __init__(
        self,
        reply_parts: list[str],
        fail_with: str | None = None,
        hit_output_limit: bool = False,
        fail_first: int | None = None,
    ) -> None:
        self.reply_parts = reply_parts
        self.fail_with = fail_with
        self.hit_output_limit = hit_output_limit
        self.fail_first = fail_first
        self.requests: list[ChatRequest] = []

    def stream(self, request: ChatRequest):
        self.requests.append(request)
        for part in self.reply_parts:
            yield TextDelta(part)
        should_fail = self.fail_with is not None
        if self.fail_first is not None:
            should_fail = should_fail and len(self.requests) <= self.fail_first
        if should_fail:
            raise ChatProviderError(self.fail_with)
        yield ChatFinished(input_tokens=100, output_tokens=20, hit_output_limit=self.hit_output_limit)


def fake_indexing_ai(
    embedder: FakeEmbedder | None = None,
    describer: FakeChatProvider | None = None,
    image_model: ChatModel = LOCAL_IMAGE_MODEL,
) -> IndexingAi:
    return IndexingAi(embedder or FakeEmbedder(), image_model if describer else None, lambda model: describer)


class FakeReranker:
    model_name = "fake-reranker"

    def __init__(self, reverse: bool = False, fail: bool = False, usd_per_million_tokens: Decimal = Decimal(0)) -> None:
        self.reverse = reverse
        self.fail = fail
        self.usd_per_million_tokens = usd_per_million_tokens
        self.calls: list[tuple[str, list[str]]] = []

    def rerank(self, query: str, documents: list[str]) -> Reranking:
        self.calls.append((query, documents))
        if self.fail:
            raise RerankError("Reranker is down.")
        scores = [float(len(documents) - index) for index in range(len(documents))]
        if self.reverse:
            scores.reverse()
        return Reranking(scores=scores, tokens=7 * len(documents))


def places(title: str = "Cell energy", section: str | None = None) -> FakeChatProvider:
    return FakeChatProvider([json.dumps({"title": title, "section": section})])


def understands(search_query: str = "rewritten query", **changes) -> FakeChatProvider:
    understanding = {
        "search_query": search_query,
        "wants_quiz": False,
        "other_request": None,
        "start_page": None,
        "end_page": None,
        "topic": None,
        **changes,
    }
    return FakeChatProvider([json.dumps(understanding)])


class FakePromptRouter:
    def __init__(self, reply: FakeChatProvider, rewriter: FakeChatProvider) -> None:
        self.reply = reply
        self.rewriter = rewriter

    def stream(self, request: ChatRequest):
        is_understanding = request.prompt_version.startswith("understand-")
        if is_understanding:
            return self.rewriter.stream(request)
        return self.reply.stream(request)


def fake_chat_ai(
    reply: FakeChatProvider,
    rewriter: FakeChatProvider | None = None,
    embedder: FakeEmbedder | None = None,
    reranker: FakeReranker | None = None,
) -> ChatAi:
    router = FakePromptRouter(reply, rewriter or understands())
    retrieval = RetrievalModels(embedder=embedder or FakeEmbedder(), reranker=reranker or FakeReranker())
    return ChatAi(provider_for=lambda model: router, retrieval=retrieval)


class FakeJudge:
    model_name = "fake-judge"

    def __init__(
        self,
        verdicts: dict[str, bool] | None = None,
        fail: set[str] | None = None,
        cost: Decimal = Decimal("0.0001"),
    ) -> None:
        self.verdicts = verdicts or {}
        self.fail = fail or set()
        self.cost = cost
        self.requests: list[JudgeRequest] = []

    def judge(self, request: JudgeRequest) -> JudgeReply:
        self.requests.append(request)
        if request.criterion in self.fail:
            raise JudgeError("Judge is down.", cost=self.cost)
        return JudgeReply(
            verdict=self.verdicts.get(request.criterion, True),
            justification=f"Checked {request.criterion}.",
            input_tokens=100,
            output_tokens=20,
            cost=self.cost,
            prompt_version=f"judge-{request.criterion}-v1",
        )


class FakeQuizProvider:
    def __init__(
        self,
        replies: list[dict | str],
        cut_off_first: int = 0,
        fail_with: str | None = None,
        on_call: Callable[[ChatRequest], None] | None = None,
    ) -> None:
        self.replies = replies
        self.cut_off_first = cut_off_first
        self.fail_with = fail_with
        self.on_call = on_call
        self.requests: list[ChatRequest] = []

    def stream(self, request: ChatRequest):
        self.requests.append(request)
        call_number = len(self.requests)
        if self.on_call is not None:
            self.on_call(request)
        if self.fail_with is not None:
            raise ChatProviderError(self.fail_with)
        reply = self.replies[min(call_number, len(self.replies)) - 1]
        if isinstance(reply, dict):
            reply = json.dumps(reply)
        yield TextDelta(reply)
        yield ChatFinished(input_tokens=100, output_tokens=20, hit_output_limit=call_number <= self.cut_off_first)

    def sent(self, call: int) -> dict:
        return json.loads(self.requests[call].messages[0].content)


def fake_quiz_ai_for(
    provider: FakeQuizProvider,
    embedder: FakeEmbedder | None = None,
    reranker: FakeReranker | None = None,
) -> QuizAi:
    retrieval = RetrievalModels(embedder=embedder or FakeEmbedder(), reranker=reranker or FakeReranker())
    return QuizAi(provider_for=lambda model: provider, random=Random(0), retrieval=retrieval)
