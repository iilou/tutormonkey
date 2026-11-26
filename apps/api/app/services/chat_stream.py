import asyncio
from collections.abc import AsyncGenerator
from contextlib import aclosing
import logging
from time import monotonic
from typing import Literal

from starlette.concurrency import run_in_threadpool

from app.integrations.chat_provider import ChatProvider, ProviderFinished, ProviderUsage, TextDelta
from app.schemas.chat_request import TerminalStatus
from app.services.chat_prompt import add_library_evidence
from app.services.chat_request_service import ChatRequestService, ChatReservation, EvidenceChanged
from app.services.retrieval import retrieve_chat_evidence

StreamEvent = tuple[Literal["start", "delta", "error", "notice", "done"], dict]
CHECKPOINT_INTERVAL = 1.0
logger = logging.getLogger(__name__)

FAILURES: dict[str, tuple[TerminalStatus, str, str]] = {
    "interrupted": ("interrupted", "stream_interrupted", "The reply was interrupted."),
    "timed_out": ("failed", "provider_timeout", "The model took too long to respond."),
    "output_limit": ("failed", "output_limit", "The reply reached the output limit."),
    "failed": ("failed", "provider_failed", "The model couldn’t finish this reply."),
    "rate_limited": ("failed", "provider_rate_limited", "The model provider is busy. Try again later."),
    "unavailable": ("failed", "provider_unavailable", "The model provider is unavailable. Try another model or try again later."),
}


class ChatStream:
    def __init__(self, reservation: ChatReservation, service: ChatRequestService, provider: ChatProvider) -> None:
        self.reservation = reservation
        self.service = service
        self.provider = provider
        self.text: list[str] = []
        self.reported: ProviderUsage | None = None
        self.actual_model: str | None = None
        self.settled = False

    async def events(self) -> AsyncGenerator[StreamEvent, None]:
        request = self.reservation.request
        yield "start", request.model_dump(mode="json")
        prompt = self.reservation.prompt
        if prompt is None:
            yield "done", request.model_dump(mode="json")
            return

        context = self.reservation.retrieval
        notice = None
        evidence = set()
        base_prompt = prompt
        if context is not None:
            result = await asyncio.to_thread(
                retrieve_chat_evidence, self.service.sessions, self.service.settings, request.id,
                context.user_id, context.question,
            )
            notice = result.notice
            prompt, evidence = add_library_evidence(prompt, result.evidence, input_limit=context.input_limit)
            if result.evidence and not evidence:
                notice = "There is no room for library evidence in this request. Using the reader context."
        if notice:
            yield "notice", {"detail": notice}
        try:
            dispatch = await run_in_threadpool(
                self.service.start_dispatch, request.id, retrieval=context,
                evidence=evidence | prompt.source_documents(), prompt_version=prompt.prompt_version,
            )
        except EvidenceChanged:
            prompt = base_prompt.without_history()
            yield "notice", {"detail": "Library sources changed before the reply. Using the reader context."}
            dispatch = await run_in_threadpool(self.service.start_dispatch, request.id)

        terminal = ProviderFinished("interrupted")
        if dispatch:
            checkpoint = 0.0
            try:
                async with aclosing(self.provider.stream(prompt.request)) as events:
                    async for event in events:
                        if isinstance(event, ProviderFinished):
                            terminal = event
                            self.reported = event.usage
                            self.actual_model = event.model_id
                            break
                        if isinstance(event, TextDelta):
                            text = event.text.replace("\x00", "\ufffd")
                            self.text.append(text)
                            if monotonic() >= checkpoint:
                                if not await run_in_threadpool(
                                    self.service.save_partial, request.id, "".join(self.text),
                                ):
                                    break
                                checkpoint = monotonic() + CHECKPOINT_INTERVAL
                            yield "delta", {"text": text}
            except Exception:
                logger.warning("A chat stream ended unexpectedly.")
                terminal = ProviderFinished("failed", self.reported)

        self.reported = terminal.usage
        status, code, detail = (
            ("completed", "", "") if terminal.reason == "completed" else FAILURES[terminal.reason]
        )
        result = await run_in_threadpool(
            self.service.finish, request.id, status, content="".join(self.text), reported=self.reported,
            actual_model=self.actual_model,
        )
        self.settled = True
        if code:
            yield "error", {"code": code, "detail": detail}
        yield "done", result.model_dump(mode="json")

    async def close(self) -> None:
        if self.reservation.prompt is not None and not self.settled:
            await run_in_threadpool(
                self.service.finish, self.reservation.request.id, "interrupted",
                content="".join(self.text), reported=self.reported, actual_model=self.actual_model,
            )
