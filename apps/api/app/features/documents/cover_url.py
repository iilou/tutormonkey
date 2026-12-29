import time
from functools import lru_cache

from app.core import storage

COVER_URL_SECONDS = 3600
SAME_URL_SECONDS = 1800
MAX_REMEMBERED_URLS = 4096


def sign_cover_url(cover_key: str) -> str:
    return sign_once(cover_key, int(time.time()) // SAME_URL_SECONDS)


@lru_cache(maxsize=MAX_REMEMBERED_URLS)
def sign_once(cover_key: str, time_window: int) -> str:
    return storage.sign_download_url(cover_key, expires_in=COVER_URL_SECONDS)
