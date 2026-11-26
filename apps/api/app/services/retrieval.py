from dataclasses import dataclass, replace
from typing import Literal
from uuid import UUID

from llama_index.core.base.base_retriever import BaseRetriever
from llama_index.core.schema import NodeWithScore, QueryBundle, TextNode
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.integrations.ollama_embeddings import EmbeddingUnavailable, OllamaEmbeddings, local_embedding_client
from app.repositories.retrieval_repository import RetrievalRepository
from app.schemas.retrieval import EvidencePassage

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
                with local_embedding_client(timeout=4) as client:
                    embeddings = OllamaEmbeddings(client)
                    model = embeddings.identity()
                    if models != {model}:
                        raise EmbeddingUnavailable()
                    query = f"Instruct: Retrieve library passages that answer the reader's question.\nQuery: {question}"
                    vector = embeddings.embed([query])[0]
                    if embeddings.identity() != model:
                        raise EmbeddingUnavailable()
            except EmbeddingUnavailable:
                model, vector = None, None
                notice = "Semantic search is unavailable. Using keyword search."

        with sessions() as session:
            session.execute(text("set local statement_timeout = '3s'"))
            retriever = LibraryRetriever(RetrievalRepository(session, owner), model, TOP_K)
            nodes = retriever.retrieve(QueryBundle(question, embedding=vector))
        evidence = tuple(replace(node.metadata["passage"], score=node.get_score()) for node in nodes)
        if not evidence:
            return RetrievalResult(notice="No matching library evidence was found. Using the reader context.")
        return RetrievalResult(evidence, notice)
    except (SQLAlchemyError, ValidationError):
        return RetrievalResult(notice="Library search is unavailable. Using the reader context.")
