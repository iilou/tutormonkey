import time
from collections.abc import Callable

from evals.shared.errors import EvalError

ATTEMPTS = 3
RETRY_PAUSE_SECONDS = 10


class Interrupted(Exception):
    pass


def try_repeatedly[Result](question_id: str, attempt: Callable[[], Result]) -> Result:
    for number in range(1, ATTEMPTS + 1):
        try:
            return attempt()
        except Interrupted as error:
            if number == ATTEMPTS:
                raise EvalError(f"{question_id} failed {ATTEMPTS} times: {error}") from None
            time.sleep(RETRY_PAUSE_SECONDS)
