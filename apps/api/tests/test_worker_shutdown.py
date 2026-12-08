import signal

import pytest

from app.features.indexing import worker


def test_worker_stops_on_sigterm():
    previous_handler = signal.getsignal(signal.SIGTERM)
    try:
        worker.listen_for_shutdown()

        assert signal.getsignal(signal.SIGTERM) is worker.stop_worker
        with pytest.raises(SystemExit) as stopped:
            worker.stop_worker(signal.SIGTERM, None)
        assert stopped.value.code == 0
    finally:
        signal.signal(signal.SIGTERM, previous_handler)
