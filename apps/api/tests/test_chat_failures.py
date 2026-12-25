import logging

import pytest

from app.core.ai.chat.base import FAILED_MESSAGE, UNAVAILABLE_MESSAGE, ChatProviderError
from app.core.ai.chat.failures import describe_failure


def test_a_provider_failure_keeps_its_message(caplog: pytest.LogCaptureFixture):
    message = describe_failure(ChatProviderError(UNAVAILABLE_MESSAGE))

    assert message == UNAVAILABLE_MESSAGE
    assert caplog.records == []


def test_an_unexpected_failure_is_logged_and_kept_from_the_user(caplog: pytest.LogCaptureFixture):
    error = RuntimeError("secret connection string")

    with caplog.at_level(logging.ERROR):
        message = describe_failure(error)

    assert message == FAILED_MESSAGE
    assert caplog.records[0].exc_info[1] is error
