import argparse
from uuid import UUID

from app.core.db import open_session
from app.features.chat.query_log import QueryTrace
from app.features.chat.retrieval import FINAL_LIMIT, STRATEGIES, retrieve


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Run one retrieval strategy for a user's library.")
    parser.add_argument("query")
    parser.add_argument("--user", type=UUID, required=True)
    parser.add_argument("--strategy", choices=STRATEGIES, default="hybrid_rerank")
    parser.add_argument("--limit", type=int, default=FINAL_LIMIT)
    options = parser.parse_args(arguments)

    trace = QueryTrace(user_id=options.user, conversation_id=None, question=options.query)
    with open_session() as db:
        passages, notice = retrieve(trace, db, options.user, options.query, options.strategy, options.limit)

    if notice:
        print(f"Notice: {notice}")
    for rank, passage in enumerate(passages, start=1):
        print(f"{rank:>2}  {passage.score:.4f}  {passage.chunk_id}  {passage.title}  {passage.location}")
    print()
    for stage in trace.stages:
        error = stage.get("error")
        suffix = ""
        if error:
            suffix = f"  error: {error}"
        print(f"{stage['stage']:<8} {stage['latency_ms']:>6} ms{suffix}")


if __name__ == "__main__":
    main()
