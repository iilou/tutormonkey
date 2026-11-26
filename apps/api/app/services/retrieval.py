from dataclasses import dataclass, replace
from functools import partial
from typing import Literal
from uuid import UUID

from llama_index.core.base.base_retriever import BaseRetriever
from llama_index.core.schema import NodeWithScore, QueryBundle, TextNode
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.integrations.ollama_embeddings import EmbeddingUnavailable, OllamaEmbeddings, local_embedding_client
from app.core.config import Settings
from app.integrations.voyage import Voyage, voyage_client
from app.repositories.retrieval_repository import RetrievalRepository
from app.schemas.retrieval import EvidencePassage
from app.services.retrieval_budget import RetrievalBudgetExceeded, charge_query

TOP_K = 6
RetrievalMode = Literal["dense", "lexical"]


@dataclass(frozen=True, slots=True)
class RetrievalResult:
    evidence: tuple[EvidencePassage, ...] = ()
    notice: str | None = None


class LibraryRetriever(BaseRetriever):
    def __init__(self, repository: RetrievalRepository, model: str | None, limit: int) -> None:
        super().__init__()
        self.repository = repository
        self.model = model
        self.limit = limit

    def _retrieve(self, query_bundle: QueryBundle) -> list[NodeWithScore]:
        if self.model is not None and query_bundle.embedding is not None:
            rows = self.repository.dense(self.model, query_bundle.embedding, self.limit)
        else:
            rows = self.repository.lexical(query_bundle.query_str, self.limit)
        return [
            NodeWithScore(node=TextNode(
                id_=str(row.chunk_id), text=row.content, metadata={"passage": row},
            ), score=row.score)
            for row in rows
        ]


def retrieve_evidence(
    sessions: sessionmaker[Session], owner: UUID, question: str, *, mode: RetrievalMode = "dense",
    voyage: Voyage | None = None,
) -> RetrievalResult:
    try:
        with sessions() as session:
            session.execute(text("set local statement_timeout = '3s'"))
            models = RetrievalRepository(session, owner).embedding_models()
        if not models:
            return RetrievalResult(notice="No library indexes are ready. Using the reader context.")

        model = None
        vector = None
        notice = None
        if mode == "dense":
            try:
                if voyage is not None:
                    model = voyage.identity()
                    if models != {model}:
                        raise EmbeddingUnavailable()
                    vector = voyage.embed([question], input_type="query")[0]
                else:
                    with local_embedding_client(timeout=4) as client:
                        embeddings = OllamaEmbeddings(client)
                        model = embeddings.identity()
                        if models != {model}:
                            raise EmbeddingUnavailable()
                        query = f"Instruct: Retrieve library passages that answer the reader's question.\nQuery: {question}"
                        vector = embeddings.embed([query])[0]
                        if embeddings.identity() != model:
                            raise EmbeddingUnavailable()
            except RetrievalBudgetExceeded:
                model, vector = None, None
                notice = "Query budget limit reached for semantic search. Using keyword search."
            except EmbeddingUnavailable:
                model, vector = None, None
                notice = "Semantic search is unavailable. Using keyword search."

        with sessions() as session:
            session.execute(text("set local statement_timeout = '3s'"))
            limit = 16 if voyage is not None else TOP_K
            retriever = LibraryRetriever(RetrievalRepository(session, owner), model, limit)
            nodes = retriever.retrieve(QueryBundle(question, embedding=vector))
        evidence = tuple(replace(node.metadata["passage"], score=node.get_score()) for node in nodes)
        if not evidence:
            return RetrievalResult(notice="No matching library evidence was found. Using the reader context.")
        if voyage is not None and len(evidence) > 1:
            try:
                order = voyage.rerank(question, [passage.content for passage in evidence], TOP_K)
                evidence = tuple(evidence[i] for i in order)
            except RetrievalBudgetExceeded:
                notice = "Query budget limit reached for reranking. Using the original search order."
            except EmbeddingUnavailable:
                notice = "Reranking is unavailable. Using the original search order."
        return RetrievalResult(evidence[:TOP_K], notice)
    except (SQLAlchemyError, ValidationError):
        return RetrievalResult(notice="Library search is unavailable. Using the reader context.")


def retrieve_chat_evidence(
    sessions: sessionmaker[Session], settings: Settings, request_id: UUID, owner: UUID, question: str,
) -> RetrievalResult:
    if settings.app_environment == "development":
        return retrieve_evidence(sessions, owner, question)
    if settings.hosted_library_evidence_enabled and settings.voyage_api_key:
        with voyage_client(settings.voyage_api_key.get_secret_value(), timeout=6) as client:
            return retrieve_evidence(
                sessions, owner, question, voyage=Voyage(client, partial(charge_query, sessions, settings, request_id)),
            )
    return RetrievalResult(notice="Library search is unavailable. Using the reader context.")
