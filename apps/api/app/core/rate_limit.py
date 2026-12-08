import math
import time
from collections import defaultdict, deque
from threading import Lock
from uuid import UUID

from fastapi import Depends, HTTPException

from app.core.auth import CurrentUserId
from app.core.config import settings

recent_requests: dict[tuple[str, UUID], deque[float]] = defaultdict(deque)
recent_requests_lock = Lock()


def rate_limit(action: str, limit_setting: str, window_seconds: int):
    def check_user_rate(user_id: CurrentUserId) -> None:
        limit = getattr(settings, limit_setting)
        check_rate(action, user_id, limit, window_seconds)

    return Depends(check_user_rate)


def check_rate(action: str, user_id: UUID, limit: int, window_seconds: int) -> None:
    now = time.monotonic()
    window_start = now - window_seconds
    with recent_requests_lock:
        timestamps = recent_requests[(action, user_id)]
        while timestamps and timestamps[0] <= window_start:
            timestamps.popleft()

        is_over_limit = len(timestamps) >= limit
        if is_over_limit:
            wait_seconds = max(1, math.ceil(timestamps[0] - window_start))
            raise HTTPException(
                status_code=429,
                detail=f"You're doing that too often. Try again in {wait_seconds} seconds.",
                headers={"Retry-After": str(wait_seconds)},
            )
        timestamps.append(now)


def forget_recent_requests() -> None:
    with recent_requests_lock:
        recent_requests.clear()
