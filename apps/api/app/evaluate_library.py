import argparse
import asyncio
import hashlib
import json
import re
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import replace
from decimal import Decimal
from os import environ
from pathlib import Path
from statistics import mean, median
from time import perf_counter
from typing import Literal
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.core.chat_models import LLAMA_CHAT_MODEL
from app.core.config import Settings
from app.core.database import create_database_engine
from app.integrations.chat_clients import configured_chat_providers
from app.integrations.chat_provider import ChatProvider, ProviderFinished, TextDelta
from app.integrations.ollama_embeddings import EMBEDDING_DIMENSIONS, OllamaEmbeddings, local_embedding_client
from app.repositories.ingestion_repository import IngestionDelivery, IngestionRepository
from app.schemas.chat_prompt import ChatPromptInput
from app.schemas.reader_context import ReaderSource, TextPassage, TextSource, utf16_length
from app.services.chat_citations import CitationFilter
from app.services.chat_prompt import (
    EVIDENCE_INSTRUCTIONS, EVIDENCE_PROMPT_VERSION, MAX_EVIDENCE_BYTES, REQUEST_FRAMING_TOKENS,
    add_library_evidence, build_prompt, message_cost,
)
from app.services.chat_request_service import price_usage
from app.services.document_extraction import EXTRACTION_CONFIG
from app.services.ingestion_worker import index_document
from app.services.retrieval import FUSION_CANDIDATES, RRF_K, TOP_K, RetrievalMode, retrieve_evidence

EVALS = Path(__file__).resolve().parents[3] / "evals"
Variant = Literal["no-rag"] | RetrievalMode
VARIANTS: tuple[Variant, ...] = (
    "no-rag", "dense", "lexical", "bm25", "rrf", "rrf-reranked",
)
CUTOFFS = (1, 3, TOP_K)
MODEL = replace(LLAMA_CHAT_MODEL, max_output_tokens=160)
GENERATION_OPTIONS = {"temperature": 0, "seed": 42, "num_ctx": MODEL.max_input_tokens + MODEL.max_output_tokens}
ABSTAIN = "INSUFFICIENT_EVIDENCE"
INSTRUCTIONS = (
    EVIDENCE_INSTRUCTIONS + " Answer in at most two short sentences. If the supplied material cannot "
    f"answer the question, output only {ABSTAIN}."
)


class Corpus(BaseModel):
    version: str
    documents: dict[str, str]


class Fact(BaseModel):
    document: str
    quote: str
    accepted: tuple[str, ...] = Field(min_length=1)


class Case(BaseModel):
    id: str
    category: str
    document: str
    question: str
    excerpt: str | None = None
    facts: tuple[Fact, ...]


class CorpusStorage:
    def __init__(self, documents: dict[str, str]) -> None:
        self.documents = {title: body.encode("utf-8") for title, body in documents.items()}

    def read_upload(self, key: str, size: int) -> bytes:
        contents = self.documents[key]
        if len(contents) != size:
            raise ValueError("Synthetic file size mismatch.")
        return contents


def span(document: str, quote: str) -> TextSource:
    position = document.find(quote)
    if not quote or position < 0 or document.find(quote, position + 1) >= 0:
        raise ValueError("Each evaluation quote must appear once in its source.")
    start = utf16_length(document[:position])
    return TextSource(kind="text", start=start, end=start + utf16_length(quote))


def covers(candidate: ReaderSource, gold: TextSource) -> bool:
    return isinstance(candidate, TextSource) and candidate.start <= gold.start and candidate.end >= gold.end


def matches(answer: str, alternatives: tuple[str, ...]) -> bool:
    tokens = " " + " ".join(re.findall(r"\w+", answer.casefold())) + " "
    return any(" " + " ".join(re.findall(r"\w+", item.casefold())) + " " in tokens for item in alternatives)


def load_cases(corpus: Corpus, data: bytes) -> list[Case]:
    cases = [Case.model_validate_json(line) for line in data.splitlines() if line.strip()]
    if not cases or len({case.id for case in cases}) != len(cases):
        raise ValueError("Evaluation cases must have unique IDs.")
    for case in cases:
        document = corpus.documents[case.document]
        if case.excerpt is not None:
            span(document, case.excerpt)
        for fact in case.facts:
            span(corpus.documents[fact.document], fact.quote)
        if (case.category == "unanswerable") != (not case.facts):
            raise ValueError("Only unanswerable cases may omit reference evidence.")
    return cases


@contextmanager
def indexed_corpus(
    sessions: sessionmaker[Session], corpus: Corpus, embeddings: OllamaEmbeddings,
) -> Iterator[UUID]:
    owner = uuid4()
    storage = CorpusStorage(corpus.documents)
    try:
        jobs = []
        with sessions.begin() as session:
            session.execute(text("insert into auth.users (id) values (:owner)"), {"owner": owner})
            for title, contents in storage.documents.items():
                document_id = uuid5(NAMESPACE_URL, f"tutormonkey-eval/{corpus.version}/{title}")
                session.execute(text("""
                    insert into public.documents (id, user_id, title, file_type, file_size, storage_key, upload_status)
                    values (:id, :owner, :title, 'text', :size, :key, 'available')
                """), {"id": document_id, "owner": owner, "title": title, "size": len(contents), "key": title})
                IngestionRepository(session).create_initial_job(document_id)
                job = session.scalar(text("select id from public.ingestion_jobs where document_id = :id"),
                                     {"id": document_id})
                jobs.append(IngestionDelivery(job, 1))
        for job in jobs:
            index_document(sessions, job, storage, embeddings, max_file_bytes=10 * 1024 * 1024)
        with sessions() as session:
            statuses = session.execute(text("""
                select status, error_code from public.ingestion_jobs where id = any(:jobs)
            """), {"jobs": [job.job_id for job in jobs]}).all()
            if len(statuses) != len(jobs) or any(status != "ready" for status, _ in statuses):
                raise RuntimeError(f"Synthetic indexing failed: {statuses}")
        yield owner
    finally:
        with sessions.begin() as session:
            session.execute(text("delete from public.documents where user_id = :owner"), {"owner": owner})
            session.execute(text("delete from auth.users where id = :owner"), {"owner": owner})


async def run_case(
    sessions: sessionmaker[Session], owner: UUID, corpus: Corpus, case: Case,
    variant: Variant, provider: ChatProvider,
) -> dict:
    start = perf_counter()
    evidence = ()
    if variant != "no-rag":
        result = retrieve_evidence(sessions, owner, case.question, mode=variant)
        if result.notice is not None and not result.notice.startswith("No matching"):
            raise RuntimeError(f"{variant} did not run as configured: {result.notice}")
        evidence = result.evidence
    retrieval_ms = (perf_counter() - start) * 1000
    document = corpus.documents[case.document]
    excerpt = (TextPassage(**span(document, case.excerpt).model_dump(), text=case.excerpt)
               if case.excerpt is not None else None)
    base = build_prompt(
        ChatPromptInput(question=case.question, current=excerpt), (),
        file_type="text", file_size=len(document.encode("utf-8")), model=MODEL,
    )
    extra = len(INSTRUCTIONS.encode("utf-8")) - len(EVIDENCE_INSTRUCTIONS.encode("utf-8"))
    prepared, _ = add_library_evidence(base, evidence, input_limit=MODEL.max_input_tokens - extra)
    current = prepared.request.messages[-1]
    payload = json.loads(current.content)
    payload.setdefault("library_evidence", [])
    request = replace(prepared.request, instructions=INSTRUCTIONS, messages=(
        replace(current, content=json.dumps(payload, ensure_ascii=False, separators=(",", ":"))),
    ))
    if REQUEST_FRAMING_TOKENS + len(INSTRUCTIONS.encode("utf-8")) + message_cost(request.messages[0]) > MODEL.max_input_tokens:
        raise ValueError(f"Case {case.id} exceeds the fixed evaluation prompt budget.")
    source_filter = CitationFilter(prepared.citation_sources)
    raw = []
    terminal = ProviderFinished("interrupted")
    first_token = None
    async for event in provider.stream(request):
        if isinstance(event, TextDelta):
            raw.append(event.text)
            if first_token is None and event.text:
                first_token = (perf_counter() - start) * 1000
        else:
            terminal = event
    answer = source_filter.feed("".join(raw), final=True).strip()
    citations = list(source_filter.cited.values())
    titles = {source.document_id: source.title for source in evidence}
    gold = [(fact, span(corpus.documents[fact.document], fact.quote)) for fact in case.facts]
    rejected = set(re.findall(r"\[\[(S[0-9]+)\]\]", "".join(raw))) - set(source_filter.sources)
    abstained = answer.rstrip(".").strip() == ABSTAIN
    fact_matches = [matches(answer, fact.accepted) for fact, _ in gold]
    grounded = [matched and (
        (excerpt is not None and fact.document == case.document and covers(excerpt, location))
        or any(titles[source.document_id] == fact.document and covers(source.location, location) for source in citations)
    ) for (fact, location), matched in zip(gold, fact_matches, strict=True)]
    recall = {
        str(k): sum(any(candidate.title == fact.document and covers(candidate.location, location)
                        for candidate in evidence[:k]) for fact, location in gold) / len(gold)
        for k in CUTOFFS
    } if gold and variant != "no-rag" else None
    usage = terminal.usage
    return {
        "case": case.id, "category": case.category, "answer": answer,
        "expected_sources": [{"document": fact.document, **location.model_dump()} for fact, location in gold],
        "retrieved": [{"document": row.title, **row.location.model_dump()} for row in evidence],
        "cited": [{"document": titles[row.document_id], **row.location.model_dump()} for row in citations],
        "invalid_citation_ids": sorted(rejected),
        "recall": recall, "completed": terminal.reason == "completed", "finish_reason": terminal.reason,
        "correct": terminal.reason == "completed" and (all(fact_matches) and not abstained if gold else abstained),
        "abstained": abstained,
        "grounded_facts": sum(grounded) if terminal.reason == "completed" else 0,
        "expected_facts": len(gold),
        "correct_citations": sum(any(titles[row.document_id] == fact.document and covers(row.location, location)
                                     for fact, location in gold) for row in citations),
        "citation_count": len(citations) + len(rejected),
        "retrieval_ms": retrieval_ms, "first_token_ms": first_token,
        "latency_ms": (perf_counter() - start) * 1000,
        "estimated_cost_usd": str(price_usage(usage, MODEL.input_usd_per_million, MODEL.output_usd_per_million))
        if usage else None,
    }


def summarize(rows: list[dict]) -> dict:
    def ratio(numerator, denominator):
        return numerator / denominator if denominator else None

    recalls = [row["recall"] for row in rows if row["recall"] is not None]
    unanswerable = [row for row in rows if row["category"] == "unanswerable"]
    costs = [Decimal(row["estimated_cost_usd"]) for row in rows if row["estimated_cost_usd"] is not None]
    return {
        "cases": len(rows), "completed": sum(row["completed"] for row in rows),
        "recall": {str(k): mean(row[str(k)] for row in recalls) for k in CUTOFFS} if recalls else None,
        "answer_accuracy": mean(row["correct"] for row in rows),
        "grounded_fact_rate": ratio(sum(row["grounded_facts"] for row in rows), sum(row["expected_facts"] for row in rows)),
        "citation_precision": ratio(sum(row["correct_citations"] for row in rows), sum(row["citation_count"] for row in rows)),
        "unanswerable_abstention": ratio(sum(row["completed"] and row["abstained"] for row in unanswerable), len(unanswerable)),
        "median_retrieval_ms": median(row["retrieval_ms"] for row in rows),
        "median_latency_ms": median(row["latency_ms"] for row in rows),
        "costs_complete": len(costs) == len(rows),
        "estimated_provider_cost_usd": str(sum(costs)) if costs else None,
    }


async def run(database_url: str, corpus_path: Path, cases_path: Path) -> dict:
    url = make_url(database_url)
    if url.host not in ("127.0.0.1", "localhost", "::1") or url.database != "tutormonkey_eval" or url.query:
        raise ValueError("Use a local disposable PostgreSQL database named tutormonkey_eval.")
    corpus_raw, cases_raw = corpus_path.read_bytes(), cases_path.read_bytes()
    corpus = Corpus.model_validate_json(corpus_raw)
    cases = load_cases(corpus, cases_raw)
    results = {variant: [] for variant in VARIANTS}
    engine = create_database_engine(database_url)
    sessions = sessionmaker(bind=engine)
    try:
        settings = Settings(app_environment="development", chat_enable_ollama=True)
        async with configured_chat_providers(settings, ollama_options=GENERATION_OPTIONS) as providers:
            provider = providers.get(MODEL.provider_key)
            if provider is None:
                raise RuntimeError(f"Local generation model {MODEL.id} is unavailable.")
            with local_embedding_client() as client:
                embeddings = OllamaEmbeddings(client)
                embedding_model = embeddings.identity()
                generation_digest = next(model.digest for model in client.list().models if model.model == MODEL.id)
                with indexed_corpus(sessions, corpus, embeddings) as owner:
                    for number, case in enumerate(cases):
                        rotation = number % len(VARIANTS)
                        for variant in VARIANTS[rotation:] + VARIANTS[:rotation]:
                            results[variant].append(await run_case(sessions, owner, corpus, case, variant, provider))
    finally:
        engine.dispose()
    return {
        "corpus": corpus.version, "corpus_sha256": hashlib.sha256(corpus_raw).hexdigest(),
        "cases_sha256": hashlib.sha256(cases_raw).hexdigest(), "document_count": len(corpus.documents),
        "model": MODEL.id, "generation_digest": generation_digest, "generation_options": GENERATION_OPTIONS,
        "prompt": EVIDENCE_PROMPT_VERSION, "instructions_sha256": hashlib.sha256(INSTRUCTIONS.encode()).hexdigest(),
        "max_input_tokens": MODEL.max_input_tokens, "max_output_tokens": MODEL.max_output_tokens,
        "embedding_model": embedding_model, "embedding_dimensions": EMBEDDING_DIMENSIONS, "index": EXTRACTION_CONFIG,
        "retrieval": {"top_k": TOP_K, "evidence_bytes": MAX_EVIDENCE_BYTES, "rrf_k": RRF_K,
                      "fusion_candidates": FUSION_CANDIDATES, "bm25": {"k1": 1.2, "b": 0.75},
                      "reranker": "local query-term coverage"},
        "scoring": "synthetic reference facts, exact phrase matching and gold-span containment",
        "variants": {variant: {"metrics": summarize(rows), "cases": rows} for variant, rows in results.items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--corpus", type=Path, default=EVALS / "library-v1-corpus.json")
    parser.add_argument("--cases", type=Path, default=EVALS / "library-v1.jsonl")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    database_url = environ.get("TUTORMONKEY_EVAL_DATABASE_URL")
    if not database_url:
        parser.error("Set TUTORMONKEY_EVAL_DATABASE_URL to the local migrated tutormonkey_eval database.")
    report = asyncio.run(run(database_url, args.corpus, args.cases))
    output = json.dumps(report, indent=2, ensure_ascii=True) + "\n"
    if args.output:
        args.output.write_text(output, encoding="utf-8")
    else:
        print(output, end="")
    if not all(row["completed"] for variant in report["variants"].values() for row in variant["cases"]):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
